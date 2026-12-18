import { Router } from 'express';
import { firstIndexOnOrAfter, isMonth, monthRange, occurrence } from '../dates.js';
import { badRequest, bool, cents, date, id, notFound, oneOf, paramId, text } from '../validate.js';

const CADENCES = ['weekly', 'biweekly', 'monthly', 'manual'];

// An income source is either recurring (weekly, biweekly, monthly), which logs
// an entry by itself on every payday up to today, or manual (wages, side
// work, gifts), where each payment is logged by hand. Every payment is an
// income entry; auto-logged ones can be edited or deleted like any other.

export const toSource = (row) => ({
  id: row.id,
  name: row.name,
  cadence: row.cadence,
  amountCents: row.amount_cents,
  startDate: row.start_date,
  active: row.active === 1,
  nextDate:
    row.cadence !== 'manual' && row.active === 1
      ? occurrence(row.start_date, row.cadence, row.next_index)
      : null,
});

export const toEntry = (row) => ({
  id: row.id,
  sourceId: row.source_id,
  date: row.date,
  amountCents: row.amount_cents,
  note: row.note,
  auto: row.auto === 1,
});

// Log every payday that has come due since the last visit. Safe to call on
// every request: next_index records how far each source has been logged, so
// a deleted auto entry is never logged again.
export function postDueIncome(db, userId, today) {
  const sources = db
    .prepare(
      `SELECT * FROM income_sources
       WHERE user_id = ? AND active = 1 AND cadence <> 'manual'`,
    )
    .all(userId);
  if (sources.length === 0) return;
  const insert = db.prepare(
    `INSERT INTO income_entries (user_id, source_id, date, amount_cents, auto)
     VALUES (?, ?, ?, ?, 1)`,
  );
  const advance = db.prepare('UPDATE income_sources SET next_index = ? WHERE id = ?');
  db.transaction(() => {
    for (const s of sources) {
      let i = s.next_index;
      // The cap stops a start date decades ago from logging thousands of entries at once.
      while (i - s.next_index < 1000) {
        const d = occurrence(s.start_date, s.cadence, i);
        if (d > today) break;
        insert.run(userId, s.id, d, s.amount_cents);
        i++;
      }
      if (i !== s.next_index) advance.run(i, s.id);
    }
  })();
}

export function incomeRoutes(db, { today }) {
  const r = Router();

  // ---- sources ----
  const listSources = db.prepare(
    'SELECT * FROM income_sources WHERE user_id = ? ORDER BY active DESC, name COLLATE NOCASE',
  );
  const getSource = db.prepare('SELECT * FROM income_sources WHERE id = ? AND user_id = ?');
  const insertSource = db.prepare(
    `INSERT INTO income_sources (user_id, name, cadence, amount_cents, start_date, active)
     VALUES (@userId, @name, @cadence, @amountCents, @startDate, @active)`,
  );
  const updateSource = db.prepare(
    `UPDATE income_sources SET name = @name, cadence = @cadence, amount_cents = @amountCents,
       start_date = @startDate, active = @active, next_index = @nextIndex
     WHERE id = @id AND user_id = @userId`,
  );
  const lastAutoDate = db.prepare(
    'SELECT MAX(date) AS d FROM income_entries WHERE source_id = ? AND auto = 1',
  );

  const loadSource = (sourceId, userId) => {
    const row = getSource.get(sourceId, userId);
    if (!row) throw notFound('Income source not found');
    return row;
  };

  function parseSource(input, userId) {
    const cadence = oneOf(input.cadence, 'Schedule', CADENCES, { required: true });
    const values = {
      userId,
      name: text(input.name, 'Name', { required: true, max: 60 }),
      cadence,
      amountCents: cents(input.amountCents, 'Amount', { min: 1 }) ?? null,
      startDate: date(input.startDate, 'First payday') ?? null,
      active: (bool(input.active, 'Active') ?? true) ? 1 : 0,
    };
    if (cadence === 'manual') {
      values.startDate = null;
    } else {
      if (values.amountCents === null) throw badRequest('A recurring source needs an amount');
      if (values.startDate === null) throw badRequest('A recurring source needs a first payday');
    }
    return values;
  }

  r.get('/sources', (req, res) => {
    postDueIncome(db, req.userId, today());
    res.json(listSources.all(req.userId).map(toSource));
  });

  r.post('/sources', (req, res) => {
    const info = insertSource.run(parseSource(req.body ?? {}, req.userId));
    postDueIncome(db, req.userId, today());
    res.status(201).json(toSource(getSource.get(info.lastInsertRowid, req.userId)));
  });

  r.patch('/sources/:id', (req, res) => {
    const sourceId = paramId(req.params.id);
    const row = loadSource(sourceId, req.userId);
    const values = parseSource({ ...toSource(row), ...req.body }, req.userId);

    let nextIndex = row.next_index;
    if (values.cadence !== 'manual') {
      const scheduleChanged =
        values.cadence !== row.cadence || values.startDate !== row.start_date;
      if (scheduleChanged) {
        // Continue after the last payday already logged, so nothing is logged twice.
        const last = lastAutoDate.get(sourceId).d;
        nextIndex = last
          ? firstIndexOnOrAfter(values.startDate, values.cadence, last, { strict: true })
          : 0;
      } else if (row.active === 0 && values.active === 1) {
        // Resuming a paused source skips the paydays missed while it was paused.
        nextIndex = firstIndexOnOrAfter(values.startDate, values.cadence, today(), {
          from: row.next_index,
        });
      }
    }

    updateSource.run({ ...values, nextIndex, id: sourceId });
    postDueIncome(db, req.userId, today());
    res.json(toSource(getSource.get(sourceId, req.userId)));
  });

  // Entries already logged are kept (as unlinked income) unless ?entries=delete.
  r.delete('/sources/:id', (req, res) => {
    const sourceId = paramId(req.params.id);
    loadSource(sourceId, req.userId);
    db.transaction(() => {
      if (req.query.entries === 'delete') {
        db.prepare('DELETE FROM income_entries WHERE source_id = ? AND user_id = ?').run(
          sourceId,
          req.userId,
        );
      }
      db.prepare('DELETE FROM income_sources WHERE id = ? AND user_id = ?').run(sourceId, req.userId);
    })();
    res.status(204).end();
  });

  // ---- entries ----
  const getEntry = db.prepare('SELECT * FROM income_entries WHERE id = ? AND user_id = ?');
  const insertEntry = db.prepare(
    `INSERT INTO income_entries (user_id, source_id, date, amount_cents, note)
     VALUES (@userId, @sourceId, @date, @amountCents, @note)`,
  );
  const updateEntry = db.prepare(
    `UPDATE income_entries SET source_id = @sourceId, date = @date,
       amount_cents = @amountCents, note = @note
     WHERE id = @id AND user_id = @userId`,
  );

  const loadEntry = (entryId, userId) => {
    const row = getEntry.get(entryId, userId);
    if (!row) throw notFound('Income entry not found');
    return row;
  };

  function parseEntry(input, userId) {
    const sourceId = id(input.sourceId, 'Source') ?? null;
    if (sourceId !== null && !getSource.get(sourceId, userId)) throw badRequest('Income source not found');
    return {
      userId,
      sourceId,
      date: date(input.date, 'Date', { required: true }),
      amountCents: cents(input.amountCents, 'Amount', { required: true, min: 1 }),
      note: text(input.note, 'Note', { max: 500 }) ?? '',
    };
  }

  r.get('/entries', (req, res) => {
    postDueIncome(db, req.userId, today());
    const { month } = req.query;
    let rows;
    if (month !== undefined) {
      if (!isMonth(month)) throw badRequest('month must look like 2026-01');
      const [from, to] = monthRange(month);
      rows = db
        .prepare(
          `SELECT * FROM income_entries WHERE user_id = ? AND date >= ? AND date < ?
           ORDER BY date DESC, id DESC`,
        )
        .all(req.userId, from, to);
    } else {
      rows = db
        .prepare('SELECT * FROM income_entries WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 5000')
        .all(req.userId);
    }
    res.json(rows.map(toEntry));
  });

  r.post('/entries', (req, res) => {
    const info = insertEntry.run(parseEntry(req.body ?? {}, req.userId));
    res.status(201).json(toEntry(getEntry.get(info.lastInsertRowid, req.userId)));
  });

  r.patch('/entries/:id', (req, res) => {
    const entryId = paramId(req.params.id);
    const current = toEntry(loadEntry(entryId, req.userId));
    updateEntry.run({ ...parseEntry({ ...current, ...req.body }, req.userId), id: entryId });
    res.json(toEntry(getEntry.get(entryId, req.userId)));
  });

  r.delete('/entries/:id', (req, res) => {
    const entryId = paramId(req.params.id);
    loadEntry(entryId, req.userId);
    db.prepare('DELETE FROM income_entries WHERE id = ? AND user_id = ?').run(entryId, req.userId);
    res.status(204).end();
  });

  return r;
}
