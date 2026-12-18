import { Router } from 'express';
import { addMonths, isMonth, monthRange, occurrence } from '../dates.js';
import { badRequest } from '../validate.js';
import { postDueIncome } from './income.js';

const TREND_MONTHS = 6;

// Everything the dashboard needs for one month in a single request.
export function summaryRoutes(db, { today }) {
  const r = Router();

  const incomeTotal = db.prepare(
    `SELECT COALESCE(SUM(amount_cents), 0) AS cents, COUNT(*) AS n FROM income_entries
     WHERE user_id = ? AND date >= ? AND date < ?`,
  );
  const spendingByCategory = db.prepare(
    `SELECT category_id, SUM(amount_cents) AS cents, COUNT(*) AS n FROM transactions
     WHERE user_id = ? AND date >= ? AND date < ? GROUP BY category_id`,
  );
  const categories = db.prepare(
    'SELECT * FROM categories WHERE user_id = ? ORDER BY sort_order, name COLLATE NOCASE',
  );
  const spendingByMonth = db.prepare(
    `SELECT substr(date, 1, 7) AS month, SUM(amount_cents) AS cents FROM transactions
     WHERE user_id = ? AND date >= ? AND date < ? GROUP BY month`,
  );
  const incomeByMonth = db.prepare(
    `SELECT substr(date, 1, 7) AS month, SUM(amount_cents) AS cents FROM income_entries
     WHERE user_id = ? AND date >= ? AND date < ? GROUP BY month`,
  );
  const recurring = db.prepare(
    `SELECT * FROM income_sources WHERE user_id = ? AND active = 1 AND cadence <> 'manual'`,
  );
  const manualWithoutEntry = db.prepare(
    `SELECT id, name FROM income_sources s
     WHERE s.user_id = ? AND s.active = 1 AND s.cadence = 'manual'
       AND NOT EXISTS (SELECT 1 FROM income_entries e
                       WHERE e.source_id = s.id AND e.date >= ? AND e.date < ?)
     ORDER BY name COLLATE NOCASE`,
  );

  r.get('/', (req, res) => {
    const todayStr = today();
    const thisMonth = todayStr.slice(0, 7);
    const month = req.query.month ?? thisMonth;
    if (!isMonth(month)) throw badRequest('month must look like 2026-01');

    postDueIncome(db, req.userId, todayStr);
    const [from, to] = monthRange(month);
    const uid = req.userId;

    const income = incomeTotal.get(uid, from, to);
    const spentRows = spendingByCategory.all(uid, from, to);
    const spent = new Map(spentRows.map((row) => [row.category_id, row]));
    const cats = categories.all(uid);

    const line = (c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      spentCents: spent.get(c.id)?.cents ?? 0,
      count: spent.get(c.id)?.n ?? 0,
    });
    const tree = cats
      .filter((c) => c.parent_id === null)
      .map((c) => {
        const children = cats.filter((ch) => ch.parent_id === c.id).map(line);
        const own = line(c);
        return {
          ...own,
          budgetCents: c.monthly_budget_cents,
          ownSpentCents: own.spentCents,
          spentCents: own.spentCents + children.reduce((s, ch) => s + ch.spentCents, 0),
          count: own.count + children.reduce((s, ch) => s + ch.count, 0),
          children,
        };
      });

    // Paydays of recurring sources still to come this month.
    let expectedIncomeCents = 0;
    if (month >= thisMonth) {
      for (const s of recurring.all(uid)) {
        for (let i = s.next_index, n = 0; n < 40; i++, n++) {
          const d = occurrence(s.start_date, s.cadence, i);
          if (d >= to) break;
          if (d >= from) expectedIncomeCents += s.amount_cents;
        }
      }
    }

    const trendFrom = `${addMonths(month, -(TREND_MONTHS - 1))}-01`;
    const spentTrend = new Map(spendingByMonth.all(uid, trendFrom, to).map((r) => [r.month, r.cents]));
    const incomeTrend = new Map(incomeByMonth.all(uid, trendFrom, to).map((r) => [r.month, r.cents]));
    const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
      const m = addMonths(month, i - (TREND_MONTHS - 1));
      return { month: m, incomeCents: incomeTrend.get(m) ?? 0, spentCents: spentTrend.get(m) ?? 0 };
    });

    res.json({
      month,
      incomeCents: income.cents,
      incomeCount: income.n,
      expectedIncomeCents,
      spentCents: spentRows.reduce((s, row) => s + row.cents, 0),
      transactionCount: spentRows.reduce((s, row) => s + row.n, 0),
      budgetedCents: tree.reduce((s, c) => s + (c.budgetCents ?? 0), 0),
      categories: tree,
      uncategorized: { spentCents: spent.get(null)?.cents ?? 0, count: spent.get(null)?.n ?? 0 },
      trend,
      manualReminders: month === thisMonth ? manualWithoutEntry.all(uid, from, to) : [],
    });
  });

  return r;
}
