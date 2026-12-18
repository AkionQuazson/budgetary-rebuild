import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

let srv;
before(async () => {
  srv = await startServer();
});
after(() => srv.close());

describe('auth', () => {
  test('register validates input and rejects duplicate names regardless of case', async () => {
    const short = await srv.call('POST', '/auth/register', { body: { username: 'bo', password: 'password123' } });
    assert.equal(short.status, 400);
    const weak = await srv.call('POST', '/auth/register', { body: { username: 'bobby', password: 'short' } });
    assert.equal(weak.status, 400);

    await srv.signUp('Carol');
    const dupe = await srv.call('POST', '/auth/register', { body: { username: 'carol', password: 'password123' } });
    assert.equal(dupe.status, 409);
  });

  test('login gives one message for unknown users and wrong passwords', async () => {
    await srv.signUp('dave', 'correct-horse');
    const wrong = await srv.call('POST', '/auth/login', { body: { username: 'dave', password: 'nope-nope' } });
    const unknown = await srv.call('POST', '/auth/login', { body: { username: 'nobody', password: 'nope-nope' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error, unknown.body.error);

    const ok = await srv.call('POST', '/auth/login', { body: { username: 'DAVE', password: 'correct-horse' } });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    assert.ok(ok.body.expiresAt > Date.now());
    assert.equal(ok.body.user.username, 'dave');
    assert.equal(ok.body.user.passwordHash, undefined);
  });

  test('data routes need a valid token', async () => {
    assert.equal((await srv.call('GET', '/transactions')).status, 401);
    assert.equal((await srv.call('GET', '/transactions', { token: 'garbage' })).status, 401);
    const me = await srv.signUp('erin');
    assert.equal((await me.get('/auth/me')).body.user.username, 'erin');
  });
});

describe('isolation between users', () => {
  test("one user can neither see nor touch another user's data", async () => {
    const a = await srv.signUp('iso-a');
    const b = await srv.signUp('iso-b');
    const cat = (await a.post('/categories', { name: 'Rent' })).body;
    const tx = (await a.post('/transactions', { date: '2026-04-01', amountCents: 1000, categoryId: cat.id })).body;

    assert.deepEqual((await b.get('/categories')).body, []);
    assert.deepEqual((await b.get('/transactions')).body, []);
    assert.equal((await b.patch(`/transactions/${tx.id}`, { amountCents: 1 })).status, 404);
    assert.equal((await b.del(`/categories/${cat.id}`)).status, 404);
    // Nor file their own spending under someone else's category.
    const sneaky = await b.post('/transactions', { date: '2026-04-01', amountCents: 5, categoryId: cat.id });
    assert.equal(sneaky.status, 400);
    const bulk = await b.post('/transactions/categorize', { ids: [tx.id], categoryId: null });
    assert.equal(bulk.body.updated, 0);
  });
});

describe('categories', () => {
  test('subcategories nest one level and carry no budget of their own', async () => {
    const u = await srv.signUp('cats');
    const food = (await u.post('/categories', { name: 'Food', color: '#22C55E', monthlyBudgetCents: 50000 })).body;
    assert.equal(food.color, '#22c55e');
    const groceries = (await u.post('/categories', { name: 'Groceries', parentId: food.id, monthlyBudgetCents: 999 })).body;
    assert.equal(groceries.monthlyBudgetCents, null);

    const deep = await u.post('/categories', { name: 'Produce', parentId: groceries.id });
    assert.equal(deep.status, 400);
    const dupe = await u.post('/categories', { name: 'food' });
    assert.equal(dupe.status, 400);
    // Same name is fine under a different parent.
    assert.equal((await u.post('/categories', { name: 'Food', parentId: food.id })).status, 201);
    const asChild = await u.patch(`/categories/${food.id}`, { parentId: groceries.id });
    assert.equal(asChild.status, 400);
  });

  test('deleting a category removes its subcategories and uncategorizes their spending', async () => {
    const u = await srv.signUp('catdel');
    const fun = (await u.post('/categories', { name: 'Fun' })).body;
    const games = (await u.post('/categories', { name: 'Games', parentId: fun.id })).body;
    const tx = (await u.post('/transactions', { date: '2026-04-02', amountCents: 6000, categoryId: games.id })).body;

    assert.equal((await u.del(`/categories/${fun.id}`)).status, 204);
    assert.deepEqual((await u.get('/categories')).body, []);
    const [after] = (await u.get('/transactions')).body;
    assert.equal(after.id, tx.id);
    assert.equal(after.categoryId, null);
  });

  test('renaming a category keeps its transactions attached', async () => {
    const u = await srv.signUp('rename');
    const c = (await u.post('/categories', { name: 'Gas' })).body;
    await u.post('/transactions', { date: '2026-04-03', amountCents: 4000, categoryId: c.id });
    await u.patch(`/categories/${c.id}`, { name: 'Fuel' });
    const [tx] = (await u.get(`/transactions?category=${c.id}`)).body;
    assert.equal(tx.categoryId, c.id);
  });
});

describe('transactions', () => {
  test('amounts are exact integer cents and validated', async () => {
    const u = await srv.signUp('money');
    await u.post('/transactions', { date: '2026-04-01', amountCents: 10 });
    await u.post('/transactions', { date: '2026-04-01', amountCents: 20 });
    const s = (await u.get('/summary?month=2026-04')).body;
    assert.equal(s.spentCents, 30);

    for (const bad of [
      { date: '2026-04-01', amountCents: 10.5 },
      { date: '2026-04-01', amountCents: 0 },
      { date: '2026-04-01', amountCents: '10' },
      { date: '2026-02-30', amountCents: 10 },
      { amountCents: 10 },
    ]) {
      assert.equal((await u.post('/transactions', bad)).status, 400, JSON.stringify(bad));
    }
  });

  test('filters by month, category (with subcategories), uncategorized and search', async () => {
    const u = await srv.signUp('filters');
    const home = (await u.post('/categories', { name: 'Home' })).body;
    const tools = (await u.post('/categories', { name: 'Tools', parentId: home.id })).body;
    await u.post('/transactions', { date: '2026-03-31', amountCents: 100, description: 'March rent', categoryId: home.id });
    await u.post('/transactions', { date: '2026-04-01', amountCents: 200, description: 'April rent', categoryId: home.id });
    await u.post('/transactions', { date: '2026-04-10', amountCents: 300, description: 'Hammer', categoryId: tools.id });
    await u.post('/transactions', { date: '2026-04-20', amountCents: 400, description: '50% off sale' });

    const april = (await u.get('/transactions?month=2026-04')).body;
    assert.deepEqual(april.map((t) => t.amountCents), [400, 300, 200]); // newest first
    const homeApril = (await u.get(`/transactions?month=2026-04&category=${home.id}`)).body;
    assert.deepEqual(homeApril.map((t) => t.amountCents), [300, 200]);
    const loose = (await u.get('/transactions?category=uncategorized')).body;
    assert.deepEqual(loose.map((t) => t.amountCents), [400]);
    // % is matched literally, not as a wildcard.
    assert.equal((await u.get(`/transactions?q=${encodeURIComponent('50%')}`)).body.length, 1);
    assert.equal((await u.get(`/transactions?q=${encodeURIComponent('%')}`)).body.length, 1);
    assert.equal((await u.get('/transactions?month=2026-4')).status, 400);
  });

  test('partial edits, bulk categorize and delete', async () => {
    const u = await srv.signUp('edits');
    const c = (await u.post('/categories', { name: 'Coffee' })).body;
    const t1 = (await u.post('/transactions', { date: '2026-04-01', amountCents: 450, description: 'Latte' })).body;
    const t2 = (await u.post('/transactions', { date: '2026-04-02', amountCents: 500 })).body;

    const edited = (await u.patch(`/transactions/${t1.id}`, { amountCents: 475 })).body;
    assert.equal(edited.amountCents, 475);
    assert.equal(edited.description, 'Latte');

    const bulk = (await u.post('/transactions/categorize', { ids: [t1.id, t2.id], categoryId: c.id })).body;
    assert.equal(bulk.updated, 2);
    assert.equal((await u.get('/transactions?category=uncategorized')).body.length, 0);

    assert.equal((await u.del(`/transactions/${t2.id}`)).status, 204);
    assert.equal((await u.del(`/transactions/${t2.id}`)).status, 404);
  });
});

describe('income', () => {
  test('a monthly source logs past paydays once, clamped to short months', async () => {
    srv.clock.today = '2026-04-15';
    const u = await srv.signUp('payday');
    const job = (await u.post('/income/sources', {
      name: 'Salary', cadence: 'monthly', amountCents: 400000, startDate: '2026-01-31',
    })).body;
    assert.equal(job.nextDate, '2026-04-30');

    const entries = (await u.get('/income/entries')).body;
    assert.deepEqual(entries.map((e) => e.date), ['2026-03-31', '2026-02-28', '2026-01-31']);
    assert.ok(entries.every((e) => e.auto && e.sourceId === job.id));

    // Deleting an auto entry does not bring it back on the next visit.
    await u.del(`/income/entries/${entries[0].id}`);
    assert.equal((await u.get('/income/entries')).body.length, 2);

    srv.clock.today = '2026-05-01';
    const later = (await u.get('/income/entries?month=2026-04')).body;
    assert.deepEqual(later.map((e) => [e.date, e.amountCents]), [['2026-04-30', 400000]]);
    srv.clock.today = '2026-04-15';
  });

  test('pausing and resuming skips the paydays missed while paused', async () => {
    srv.clock.today = '2026-04-01';
    const u = await srv.signUp('pause');
    const s = (await u.post('/income/sources', {
      name: 'Gig', cadence: 'weekly', amountCents: 10000, startDate: '2026-04-01',
    })).body;
    assert.equal((await u.get('/income/entries')).body.length, 1);

    await u.patch(`/income/sources/${s.id}`, { active: false });
    srv.clock.today = '2026-04-20';
    assert.equal((await u.get('/income/entries')).body.length, 1);

    const resumed = (await u.patch(`/income/sources/${s.id}`, { active: true })).body;
    assert.equal(resumed.nextDate, '2026-04-22');
    assert.equal((await u.get('/income/entries')).body.length, 1);
    srv.clock.today = '2026-04-15';
  });

  test('changing the schedule never logs a payday twice', async () => {
    srv.clock.today = '2026-04-15';
    const u = await srv.signUp('resched');
    const s = (await u.post('/income/sources', {
      name: 'Pay', cadence: 'biweekly', amountCents: 150000, startDate: '2026-03-20',
    })).body; // logs 03-20 and 04-03
    const moved = (await u.patch(`/income/sources/${s.id}`, { cadence: 'monthly', startDate: '2026-03-01' })).body;
    assert.equal(moved.nextDate, '2026-05-01');
    const dates = (await u.get('/income/entries')).body.map((e) => e.date);
    assert.deepEqual(dates, ['2026-04-03', '2026-03-20']);
  });

  test('manual sources need no schedule and log only what is entered', async () => {
    const u = await srv.signUp('wages');
    const shop = (await u.post('/income/sources', { name: 'Shop shifts', cadence: 'manual' })).body;
    assert.equal(shop.nextDate, null);
    assert.equal((await u.post('/income/sources', { name: 'Bad', cadence: 'monthly' })).status, 400);

    let s = (await u.get('/summary')).body;
    assert.deepEqual(s.manualReminders, [{ id: shop.id, name: 'Shop shifts' }]);

    await u.post('/income/entries', { sourceId: shop.id, date: '2026-04-10', amountCents: 23456, note: 'Week 1' });
    await u.post('/income/entries', { date: '2026-04-11', amountCents: 5000, note: 'Birthday gift' });
    s = (await u.get('/summary')).body;
    assert.deepEqual(s.manualReminders, []);
    assert.equal(s.incomeCents, 28456);

    assert.equal((await u.post('/income/entries', { date: '2026-04-11', amountCents: -5 })).status, 400);
  });

  test('deleting a source keeps its entries unless asked otherwise', async () => {
    const u = await srv.signUp('keep');
    const a = (await u.post('/income/sources', { name: 'A', cadence: 'manual' })).body;
    const b = (await u.post('/income/sources', { name: 'B', cadence: 'manual' })).body;
    await u.post('/income/entries', { sourceId: a.id, date: '2026-04-01', amountCents: 100 });
    await u.post('/income/entries', { sourceId: b.id, date: '2026-04-01', amountCents: 200 });

    await u.del(`/income/sources/${a.id}`);
    await u.del(`/income/sources/${b.id}?entries=delete`);
    const left = (await u.get('/income/entries')).body;
    assert.deepEqual(left.map((e) => [e.amountCents, e.sourceId]), [[100, null]]);
  });
});

describe('summary', () => {
  test('totals, budget roll-up, uncategorized, expected income and trend', async () => {
    srv.clock.today = '2026-04-15';
    const u = await srv.signUp('dash');
    const food = (await u.post('/categories', { name: 'Food', monthlyBudgetCents: 60000 })).body;
    const eatOut = (await u.post('/categories', { name: 'Eating out', parentId: food.id })).body;
    const rent = (await u.post('/categories', { name: 'Rent', monthlyBudgetCents: 150000 })).body;
    await u.post('/categories', { name: 'Unbudgeted' });

    await u.post('/transactions', { date: '2026-04-02', amountCents: 20000, categoryId: food.id });
    await u.post('/transactions', { date: '2026-04-03', amountCents: 4500, categoryId: eatOut.id });
    await u.post('/transactions', { date: '2026-04-04', amountCents: -500, categoryId: eatOut.id }); // refund
    await u.post('/transactions', { date: '2026-04-01', amountCents: 150000, categoryId: rent.id });
    await u.post('/transactions', { date: '2026-04-05', amountCents: 1234 });
    await u.post('/transactions', { date: '2026-03-05', amountCents: 9999, categoryId: rent.id });

    await u.post('/income/sources', { name: 'Pay', cadence: 'biweekly', amountCents: 200000, startDate: '2026-04-03' });

    const s = (await u.get('/summary?month=2026-04')).body;
    assert.equal(s.spentCents, 20000 + 4500 - 500 + 150000 + 1234);
    assert.equal(s.budgetedCents, 210000);
    assert.equal(s.incomeCents, 200000); // 04-03 logged; 04-17 is still to come
    assert.equal(s.expectedIncomeCents, 200000);
    assert.deepEqual(s.uncategorized, { spentCents: 1234, count: 1 });

    const f = s.categories.find((c) => c.id === food.id);
    assert.equal(f.ownSpentCents, 20000);
    assert.equal(f.spentCents, 24000);
    assert.equal(f.children[0].spentCents, 4000);
    assert.equal(s.categories.length, 3);

    assert.deepEqual(s.trend.map((t) => t.month), ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04']);
    assert.equal(s.trend[4].spentCents, 9999);
    assert.equal(s.trend[5].incomeCents, 200000);

    const past = (await u.get('/summary?month=2026-03')).body;
    assert.equal(past.expectedIncomeCents, 0);
    assert.equal((await u.get('/summary?month=April')).status, 400);
  });
});
