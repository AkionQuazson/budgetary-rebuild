import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api.js';
import { TransactionForm } from '../components/forms.jsx';
import { CategorySelect, Empty, ErrorBox, MonthPicker, Swatch } from '../components/ui.jsx';
import { formatCents, formatDate } from '../format.js';
import { useCategories, useLoad, useMonth } from '../hooks.js';

// Spreadsheet apps run cells that start with = + - @ as formulas; prefix them.
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function downloadCsv(filename, rows) {
  const blob = new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export default function Transactions() {
  const [month, setMonth] = useMonth();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const q = params.get('q') ?? '';
  const [search, setSearch] = useState(q);
  const [editing, setEditing] = useState(null); // a transaction, 'new', or null
  const [selected, setSelected] = useState(() => new Set());
  const [moveTo, setMoveTo] = useState(null);
  const [bulkError, setBulkError] = useState(null);

  const categories = useCategories();
  const query = new URLSearchParams({ month, ...(category && { category }), ...(q && { q }) }).toString();
  const list = useLoad(() => api.get(`/transactions?${query}`), [query]);

  const setParam = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null || value === '') next.delete(key);
        else next.set(key, String(value));
        return next;
      },
      { replace: true },
    );

  // Search as you type, a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => search !== q && setParam('q', search.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // A new list means a new selection.
  useEffect(() => setSelected(new Set()), [query]);

  const cats = categories.data ?? [];
  const catById = new Map(cats.map((c) => [c.id, c]));
  const label = (c) => {
    if (!c) return null;
    const parent = c.parentId ? catById.get(c.parentId) : null;
    return parent ? `${parent.name} › ${c.name}` : c.name;
  };

  const rows = list.data ?? [];
  const total = rows.reduce((s, t) => s + t.amountCents, 0);
  const allSelected = rows.length > 0 && rows.every((t) => selected.has(t.id));

  const toggle = (txId) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(txId)) next.delete(txId);
      else next.add(txId);
      return next;
    });

  const applyMove = async () => {
    setBulkError(null);
    try {
      await api.post('/transactions/categorize', { ids: [...selected], categoryId: moveTo });
      setSelected(new Set());
      list.reload();
    } catch (err) {
      setBulkError(err);
    }
  };

  const exportCsv = () =>
    downloadCsv(`budgetary-${month}.csv`, [
      ['Date', 'Description', 'Category', 'Amount', 'Notes'],
      ...rows.map((t) => [t.date, t.description, label(catById.get(t.categoryId)) ?? 'Uncategorized', (t.amountCents / 100).toFixed(2), t.notes]),
    ]);

  return (
    <>
      <div className="page-head">
        <MonthPicker month={month} onChange={setMonth} />
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={exportCsv} disabled={rows.length === 0}>
            Export CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')} disabled={!categories.data}>
            + Add transaction
          </button>
        </div>
      </div>

      <div className="toolbar card">
        <div className="field field-inline">
          <label htmlFor="f-cat">Category</label>
          <CategorySelect
            id="f-cat"
            categories={cats}
            value={category === '' ? null : /^\d+$/.test(category) ? Number(category) : category}
            onChange={(v) => setParam('category', v)}
            includeNone="All categories"
            extra={<option value="uncategorized">Uncategorized only</option>}
          />
        </div>
        <div className="field field-inline field-grow">
          <label htmlFor="f-q">Search</label>
          <input id="f-q" type="search" placeholder="Description or notes" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <p className="toolbar-summary">
          {rows.length} {rows.length === 1 ? 'transaction' : 'transactions'} · <strong>{formatCents(total)}</strong> spent
        </p>
      </div>

      {selected.size > 0 && (
        <div className="bulk-bar card" role="region" aria-label="Selected transactions">
          <strong>{selected.size} selected</strong>
          <label htmlFor="bulk-cat">Move to</label>
          <CategorySelect id="bulk-cat" categories={cats} value={moveTo} onChange={setMoveTo} />
          <button type="button" className="btn btn-primary btn-sm" onClick={applyMove}>
            Apply
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
            Clear
          </button>
          <ErrorBox error={bulkError} />
        </div>
      )}

      <ErrorBox error={list.error} onRetry={list.reload} />

      <section className="card card-flush">
        {list.data && rows.length === 0 ? (
          <Empty title={q || category ? 'No transactions match these filters' : 'No transactions this month'}>
            {!q && !category && <p>Add what you spend and file it into a category to track each envelope.</p>}
          </Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th scope="col" className="col-check">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((t) => t.id)))}
                  />
                </th>
                <th scope="col">Date</th>
                <th scope="col">Description</th>
                <th scope="col">Category</th>
                <th scope="col" className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const cat = catById.get(t.categoryId);
                return (
                  <tr key={t.id} className={selected.has(t.id) ? 'selected' : undefined}>
                    <td className="col-check">
                      <input type="checkbox" aria-label={`Select ${t.description || 'transaction'}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                    </td>
                    <td className="nowrap">{formatDate(t.date)}</td>
                    <td>
                      <button type="button" className="row-link" onClick={() => setEditing(t)}>
                        {t.description || <span className="muted">No description</span>}
                      </button>
                      {t.notes && <p className="row-note">{t.notes}</p>}
                    </td>
                    <td>
                      {cat ? (
                        <span className="cat-label">
                          <Swatch color={cat.color} />
                          {label(cat)}
                        </span>
                      ) : (
                        <span className="chip chip-warning">
                          <span aria-hidden="true">! </span>Uncategorized
                        </span>
                      )}
                    </td>
                    <td className={`num${t.amountCents < 0 ? ' credit' : ''}`}>
                      {formatCents(-t.amountCents)}
                      {t.amountCents < 0 && <span className="sr-only"> refund</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {editing && (
        <TransactionForm
          transaction={editing === 'new' ? null : editing}
          categories={cats}
          month={month}
          defaultCategoryId={/^\d+$/.test(category) ? Number(category) : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}
