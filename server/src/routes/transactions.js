import { Router } from 'express';
import { isMonth, monthRange } from '../dates.js';
import { badRequest, cents, date, id, notFound, paramId, text } from '../validate.js';

export const toTransaction = (row) => ({
  id: row.id,
  categoryId: row.category_id,
  date: row.date,
  amountCents: row.amount_cents,
  description: row.description,
  notes: row.notes,
});

// Amounts are spending: positive is money out, negative is a refund or credit.
export function transactionRoutes(db) {
  const r = Router();
  const get = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?');
  const ownsCategory = db.prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?');
  const insert = db.prepare(
    `INSERT INTO transactions (user_id, category_id, date, amount_cents, description, notes)
     VALUES (@userId, @categoryId, @date, @amountCents, @description, @notes)`,
  );
  const update = db.prepare(
    `UPDATE transactions SET category_id = @categoryId, date = @date, amount_cents = @amountCents,
       description = @description, notes = @notes, updated_at = datetime('now')
     WHERE id = @id AND user_id = @userId`,
  );
  const remove = db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?');

  const load = (txId, userId) => {
    const row = get.get(txId, userId);
    if (!row) throw notFound('Transaction not found');
    return row;
  };

  const categoryOrNull = (value, userId) => {
    const categoryId = id(value, 'Category') ?? null;
    if (categoryId !== null && !ownsCategory.get(categoryId, userId)) {
      throw badRequest('Category not found');
    }
    return categoryId;
  };

  function parse(input, userId) {
    return {
      userId,
      categoryId: categoryOrNull(input.categoryId, userId),
      date: date(input.date, 'Date', { required: true }),
      amountCents: cents(input.amountCents, 'Amount', { required: true, nonZero: true }),
      description: text(input.description, 'Description', { max: 200 }) ?? '',
      notes: text(input.notes, 'Notes', { max: 2000 }) ?? '',
    };
  }

  // GET /?month=2026-01&category=<id|uncategorized>&q=coffee
  // A parent category also matches its subcategories.
  r.get('/', (req, res) => {
    const where = ['t.user_id = @userId'];
    const params = { userId: req.userId };
    const { month, category, q } = req.query;

    if (month !== undefined) {
      if (!isMonth(month)) throw badRequest('month must look like 2026-01');
      [params.from, params.to] = monthRange(month);
      where.push('t.date >= @from AND t.date < @to');
    }
    if (category === 'uncategorized') {
      where.push('t.category_id IS NULL');
    } else if (category !== undefined && category !== '') {
      params.category = paramId(category);
      where.push(
        `t.category_id IN (SELECT id FROM categories
           WHERE user_id = @userId AND (id = @category OR parent_id = @category))`,
      );
    }
    if (typeof q === 'string' && q.trim()) {
      params.q = `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(`(t.description LIKE @q ESCAPE '\\' OR t.notes LIKE @q ESCAPE '\\')`);
    }

    const rows = db
      .prepare(
        `SELECT t.* FROM transactions t WHERE ${where.join(' AND ')}
         ORDER BY t.date DESC, t.id DESC LIMIT 5000`,
      )
      .all(params);
    res.json(rows.map(toTransaction));
  });

  r.post('/', (req, res) => {
    const info = insert.run(parse(req.body ?? {}, req.userId));
    res.status(201).json(toTransaction(get.get(info.lastInsertRowid, req.userId)));
  });

  // Put many transactions in one category (or none) at once.
  r.post('/categorize', (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 1000) {
      throw badRequest('ids must be a list of 1–1000 transaction ids');
    }
    ids.forEach((v) => id(v, 'Transaction id', { required: true }));
    const categoryId = categoryOrNull(req.body.categoryId, req.userId);
    const info = db
      .prepare(
        `UPDATE transactions SET category_id = ?, updated_at = datetime('now')
         WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
      )
      .run(categoryId, req.userId, ...ids);
    res.json({ updated: info.changes });
  });

  r.patch('/:id', (req, res) => {
    const txId = paramId(req.params.id);
    const current = toTransaction(load(txId, req.userId));
    update.run({ ...parse({ ...current, ...req.body }, req.userId), id: txId });
    res.json(toTransaction(get.get(txId, req.userId)));
  });

  r.delete('/:id', (req, res) => {
    const txId = paramId(req.params.id);
    load(txId, req.userId);
    remove.run(txId, req.userId);
    res.status(204).end();
  });

  return r;
}
