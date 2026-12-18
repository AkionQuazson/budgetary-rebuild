import { useState } from 'react';
import { api } from '../api.js';
import { centsToInput, defaultDateFor, formatCents, parseMoney, todayStr } from '../format.js';
import { nextCategoryColor } from '../hooks.js';
import { CategorySelect, ColorPicker, FormError, Modal } from './ui.jsx';

function Field({ label, htmlFor, hint, children }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

function MoneyInput({ id, value, onChange, required = true, placeholder = '0.00' }) {
  return (
    <div className="money-input">
      <span aria-hidden="true">$</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// Shared save / delete plumbing for every form below.
function useSubmit(onSaved) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onSaved();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function FormActions({ busy, isEdit, onDelete, onClose, saveLabel }) {
  return (
    <footer className="modal-actions">
      {isEdit && onDelete && (
        <button type="button" className="btn btn-danger-ghost" onClick={onDelete} disabled={busy}>
          Delete
        </button>
      )}
      <span className="spacer" />
      <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Saving…' : saveLabel ?? (isEdit ? 'Save' : 'Add')}
      </button>
    </footer>
  );
}

// ---------------------------------------------------------------- transactions

export function TransactionForm({ transaction, categories, month, defaultCategoryId = null, onClose, onSaved }) {
  const isEdit = Boolean(transaction);
  const [date, setDate] = useState(transaction?.date ?? defaultDateFor(month));
  const [amount, setAmount] = useState(centsToInput(transaction?.amountCents));
  const [refund, setRefund] = useState((transaction?.amountCents ?? 1) < 0);
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [categoryId, setCategoryId] = useState(transaction?.categoryId ?? defaultCategoryId);
  const [notes, setNotes] = useState(transaction?.notes ?? '');
  const { busy, error, setError, run } = useSubmit(onSaved);

  const submit = (e) => {
    e.preventDefault();
    const cents = parseMoney(amount);
    if (!cents) return setError(new Error('Enter an amount above zero, like 12.50'));
    const body = { date, amountCents: refund ? -cents : cents, description, categoryId, notes };
    run(() => (isEdit ? api.patch(`/transactions/${transaction.id}`, body) : api.post('/transactions', body)));
  };

  const remove = () => {
    if (!window.confirm('Delete this transaction? This cannot be undone.')) return;
    run(() => api.del(`/transactions/${transaction.id}`));
  };

  return (
    <Modal title={isEdit ? 'Edit transaction' : 'Add transaction'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div className="form-row">
          <Field label="Amount" htmlFor="tx-amount">
            <MoneyInput id="tx-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date" htmlFor="tx-date">
            <input id="tx-date" type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />
          Refund or credit (money back)
        </label>
        <Field label="Description" htmlFor="tx-desc">
          <input id="tx-desc" value={description} maxLength={200} placeholder="e.g. Weekly groceries" onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Category" htmlFor="tx-cat">
          <CategorySelect id="tx-cat" categories={categories} value={categoryId} onChange={setCategoryId} />
        </Field>
        <Field label="Notes" htmlFor="tx-notes">
          <textarea id="tx-notes" rows={2} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <FormError error={error} />
        <FormActions busy={busy} isEdit={isEdit} onDelete={remove} onClose={onClose} />
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ categories

export function CategoryForm({ category, categories, defaultParentId = null, onClose, onSaved }) {
  const isEdit = Boolean(category);
  const children = isEdit ? categories.filter((c) => c.parentId === category.id) : [];
  const parents = categories.filter((c) => c.parentId === null && c.id !== category?.id);

  const [name, setName] = useState(category?.name ?? '');
  const [color, setColor] = useState(
    () =>
      category?.color ??
      categories.find((c) => c.id === defaultParentId)?.color ??
      nextCategoryColor(categories),
  );
  const [parentId, setParentId] = useState(category?.parentId ?? defaultParentId);
  const [budget, setBudget] = useState(centsToInput(category?.monthlyBudgetCents));
  const { busy, error, setError, run } = useSubmit(onSaved);
  const parent = parents.find((p) => p.id === parentId);

  const submit = (e) => {
    e.preventDefault();
    let monthlyBudgetCents = null;
    if (!parentId && budget.trim() !== '') {
      monthlyBudgetCents = parseMoney(budget);
      if (monthlyBudgetCents === null) return setError(new Error('Enter the budget as an amount, like 400 or 400.00'));
    }
    const body = { name, color, parentId: parentId ?? null, monthlyBudgetCents };
    run(() => (isEdit ? api.patch(`/categories/${category.id}`, body) : api.post('/categories', body)));
  };

  const remove = () => {
    const subs = children.length ? ` and its ${children.length} subcategor${children.length === 1 ? 'y' : 'ies'}` : '';
    if (!window.confirm(`Delete "${category.name}"${subs}? Its transactions stay, but become uncategorized.`)) return;
    run(() => api.del(`/categories/${category.id}`));
  };

  return (
    <Modal title={isEdit ? 'Edit category' : parentId ? 'Add subcategory' : 'Add category'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Name" htmlFor="cat-name">
          <input id="cat-name" value={name} required maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field
          label="Inside"
          htmlFor="cat-parent"
          hint={children.length ? 'This category has subcategories, so it stays at the top level.' : undefined}
        >
          <select
            id="cat-parent"
            value={parentId ?? ''}
            disabled={children.length > 0}
            onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Nothing (top-level category)</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {parentId ? (
          <p className="hint">Spending here counts toward the {parent?.name ?? 'parent'} budget.</p>
        ) : (
          <Field label="Monthly budget" htmlFor="cat-budget" hint="Leave empty to track spending without a limit.">
            <MoneyInput id="cat-budget" value={budget} onChange={setBudget} required={false} placeholder="No limit" />
          </Field>
        )}
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <FormError error={error} />
        <FormActions busy={busy} isEdit={isEdit} onDelete={remove} onClose={onClose} />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------- income

export const CADENCE_LABELS = {
  weekly: 'Every week',
  biweekly: 'Every two weeks',
  monthly: 'Every month',
  manual: 'Varies (log each payment)',
};

export function SourceForm({ source, onClose, onSaved }) {
  const isEdit = Boolean(source);
  const [name, setName] = useState(source?.name ?? '');
  const [cadence, setCadence] = useState(source?.cadence ?? 'monthly');
  const [amount, setAmount] = useState(centsToInput(source?.amountCents));
  const [startDate, setStartDate] = useState(source?.startDate ?? todayStr());
  const [deleteEntries, setDeleteEntries] = useState(false);
  const { busy, error, setError, run } = useSubmit(onSaved);
  const recurring = cadence !== 'manual';

  const submit = (e) => {
    e.preventDefault();
    let amountCents = null;
    if (amount.trim() !== '') {
      amountCents = parseMoney(amount);
      if (!amountCents) return setError(new Error('Enter the amount like 2500 or 2500.00'));
    }
    if (recurring && !amountCents) return setError(new Error('Recurring income needs an amount'));
    const body = { name, cadence, amountCents, startDate: recurring ? startDate : null };
    run(() => (isEdit ? api.patch(`/income/sources/${source.id}`, body) : api.post('/income/sources', body)));
  };

  const remove = () => {
    const what = deleteEntries ? 'and all the income it has logged' : '(income already logged is kept)';
    if (!window.confirm(`Delete "${source.name}" ${what}?`)) return;
    run(() => api.del(`/income/sources/${source.id}${deleteEntries ? '?entries=delete' : ''}`));
  };

  return (
    <Modal title={isEdit ? 'Edit income source' : 'Add income source'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Name" htmlFor="src-name">
          <input id="src-name" value={name} required maxLength={60} autoFocus placeholder="e.g. Salary, Weekend shifts" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="How often you're paid" htmlFor="src-cadence">
          <select id="src-cadence" value={cadence} onChange={(e) => setCadence(e.target.value)}>
            {Object.entries(CADENCE_LABELS).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-row">
          <Field label={recurring ? 'Amount each payday' : 'Typical amount (optional)'} htmlFor="src-amount">
            <MoneyInput id="src-amount" value={amount} onChange={setAmount} required={recurring} />
          </Field>
          {recurring && (
            <Field label={isEdit ? 'A payday' : 'First payday'} htmlFor="src-start">
              <input id="src-start" type="date" value={startDate} required onChange={(e) => setStartDate(e.target.value)} />
            </Field>
          )}
        </div>
        <p className="hint">
          {recurring
            ? 'Each payday is logged automatically, starting from this date (past paydays included). You can edit or delete any logged payment.'
            : 'Nothing is logged automatically. The dashboard reminds you when a month has no payment from this source yet.'}
        </p>
        {isEdit && (
          <label className="check">
            <input type="checkbox" checked={deleteEntries} onChange={(e) => setDeleteEntries(e.target.checked)} />
            When deleting, also delete the income this source has logged
          </label>
        )}
        <FormError error={error} />
        <FormActions busy={busy} isEdit={isEdit} onDelete={remove} onClose={onClose} />
      </form>
    </Modal>
  );
}

export function EntryForm({ entry, sources, month, defaultSourceId = null, onClose, onSaved }) {
  const isEdit = Boolean(entry);
  const initialSource = sources.find((s) => s.id === (entry?.sourceId ?? defaultSourceId));
  const [date, setDate] = useState(entry?.date ?? defaultDateFor(month));
  const [amount, setAmount] = useState(centsToInput(entry?.amountCents ?? initialSource?.amountCents));
  const [sourceId, setSourceId] = useState(entry?.sourceId ?? defaultSourceId);
  const [note, setNote] = useState(entry?.note ?? '');
  const { busy, error, setError, run } = useSubmit(onSaved);

  const submit = (e) => {
    e.preventDefault();
    const amountCents = parseMoney(amount);
    if (!amountCents) return setError(new Error('Enter an amount above zero, like 250.00'));
    const body = { date, amountCents, sourceId: sourceId ?? null, note };
    run(() => (isEdit ? api.patch(`/income/entries/${entry.id}`, body) : api.post('/income/entries', body)));
  };

  const remove = () => {
    if (!window.confirm(`Delete this ${formatCents(entry.amountCents)} payment?`)) return;
    run(() => api.del(`/income/entries/${entry.id}`));
  };

  return (
    <Modal title={isEdit ? 'Edit payment' : 'Log income'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div className="form-row">
          <Field label="Amount" htmlFor="inc-amount">
            <MoneyInput id="inc-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date received" htmlFor="inc-date">
            <input id="inc-date" type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Source" htmlFor="inc-source">
          <select id="inc-source" value={sourceId ?? ''} onChange={(e) => setSourceId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Other / one-off</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Note" htmlFor="inc-note">
          <input id="inc-note" value={note} maxLength={500} placeholder="e.g. Overtime, birthday gift" onChange={(e) => setNote(e.target.value)} />
        </Field>
        {entry?.auto && <p className="hint">Logged automatically from the source's schedule.</p>}
        <FormError error={error} />
        <FormActions busy={busy} isEdit={isEdit} onDelete={remove} onClose={onClose} />
      </form>
    </Modal>
  );
}
