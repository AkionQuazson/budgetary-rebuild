import { Router } from 'express';
import { badRequest, hexColor, id, integer, MAX_CENTS, notFound, paramId, text } from '../validate.js';

export const toCategory = (row) => ({
  id: row.id,
  parentId: row.parent_id,
  name: row.name,
  color: row.color,
  monthlyBudgetCents: row.monthly_budget_cents,
  sortOrder: row.sort_order,
});

// Categories nest one level. Monthly budgets live on top-level categories
// only; a subcategory's spending counts toward its parent's budget.
export function categoryRoutes(db) {
  const r = Router();
  const list = db.prepare(
    'SELECT * FROM categories WHERE user_id = ? ORDER BY sort_order, name COLLATE NOCASE',
  );
  const get = db.prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?');
  const childCount = db.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?');
  const sibling = db.prepare(
    `SELECT id FROM categories
     WHERE user_id = ? AND parent_id IS ? AND name = ? COLLATE NOCASE AND id <> ?`,
  );
  const insert = db.prepare(
    `INSERT INTO categories (user_id, parent_id, name, color, monthly_budget_cents, sort_order)
     VALUES (@userId, @parentId, @name, @color, @monthlyBudgetCents, @sortOrder)`,
  );
  const update = db.prepare(
    `UPDATE categories SET parent_id = @parentId, name = @name, color = @color,
       monthly_budget_cents = @monthlyBudgetCents, sort_order = @sortOrder
     WHERE id = @id AND user_id = @userId`,
  );
  const remove = db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?');

  const load = (catId, userId) => {
    const row = get.get(catId, userId);
    if (!row) throw notFound('Category not found');
    return row;
  };

  function parse(input, userId, selfId = 0) {
    const name = text(input.name, 'Name', { required: true, max: 60 });
    const color = hexColor(input.color, 'Color') ?? '#6b7280';
    const parentId = id(input.parentId, 'Parent category') ?? null;
    const sortOrder = integer(input.sortOrder, 'Sort order', { min: 0, max: 1_000_000 }) ?? 0;
    let monthlyBudgetCents =
      integer(input.monthlyBudgetCents, 'Monthly budget', { min: 0, max: MAX_CENTS }) ?? null;

    if (parentId !== null) {
      if (parentId === selfId) throw badRequest('A category cannot be its own parent');
      const parent = get.get(parentId, userId);
      if (!parent) throw badRequest('Parent category not found');
      if (parent.parent_id !== null) throw badRequest('Subcategories can only be one level deep');
      if (selfId && childCount.get(selfId).n > 0) {
        throw badRequest('A category that has subcategories cannot become a subcategory');
      }
      monthlyBudgetCents = null;
    }
    if (sibling.get(userId, parentId, name, selfId)) {
      throw badRequest(`There is already a category named "${name}" here`);
    }
    return { userId, parentId, name, color, monthlyBudgetCents, sortOrder };
  }

  r.get('/', (req, res) => {
    res.json(list.all(req.userId).map(toCategory));
  });

  r.post('/', (req, res) => {
    const values = parse(req.body ?? {}, req.userId);
    const info = insert.run(values);
    res.status(201).json(toCategory(get.get(info.lastInsertRowid, req.userId)));
  });

  r.patch('/:id', (req, res) => {
    const catId = paramId(req.params.id);
    const current = toCategory(load(catId, req.userId));
    const values = parse({ ...current, ...req.body }, req.userId, catId);
    update.run({ ...values, id: catId });
    res.json(toCategory(get.get(catId, req.userId)));
  });

  // Subcategories go with their parent; their transactions become uncategorized.
  r.delete('/:id', (req, res) => {
    const catId = paramId(req.params.id);
    load(catId, req.userId);
    remove.run(catId, req.userId);
    res.status(204).end();
  });

  return r;
}
