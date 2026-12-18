import { useEffect, useRef } from 'react';
import { addMonths, currentMonth, formatMonth } from '../format.js';
import { CATEGORY_COLORS, categoryTree } from '../hooks.js';

// A native <dialog>: Escape closes it and focus stays inside while it is open.
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal${wide ? ' modal-wide' : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose(); // click on the backdrop
      }}
      aria-labelledby="modal-title"
    >
      <header className="modal-head">
        <h2 id="modal-title">{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function MonthPicker({ month, onChange }) {
  const isCurrent = month === currentMonth();
  return (
    <div className="month-picker">
      <button type="button" className="icon-btn" onClick={() => onChange(addMonths(month, -1))} aria-label="Previous month">
        ‹
      </button>
      <h1 className="month-title" aria-live="polite">{formatMonth(month)}</h1>
      <button type="button" className="icon-btn" onClick={() => onChange(addMonths(month, 1))} aria-label="Next month">
        ›
      </button>
      {!isCurrent && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(currentMonth())}>
          This month
        </button>
      )}
    </div>
  );
}

export function CategorySelect({ categories, value, onChange, id, includeNone = 'Uncategorized', extra }) {
  const tree = categoryTree(categories);
  return (
    <select
      id={id}
      value={value ?? ''}
      onChange={(e) => {
        const v = e.target.value;
        onChange(v === '' ? null : /^\d+$/.test(v) ? Number(v) : v);
      }}
    >
      {includeNone && <option value="">{includeNone}</option>}
      {extra}
      {tree.map((c) => (
        <optgroup key={c.id} label={c.name}>
          <option value={c.id}>{c.name}</option>
          {c.children.map((ch) => (
            <option key={ch.id} value={ch.id}>
              {c.name} › {ch.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function ColorPicker({ value, onChange }) {
  return (
    <div className="color-picker" role="radiogroup" aria-label="Color">
      {CATEGORY_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          className="swatch-btn"
          style={{ '--swatch': c }}
          onClick={() => onChange(c)}
        />
      ))}
      <label className="swatch-custom" title="Custom color">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom color" />
        <span>Custom</span>
      </label>
    </div>
  );
}

export const Swatch = ({ color }) => <span className="swatch" style={{ background: color }} aria-hidden="true" />;

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="alert alert-critical" role="alert">
      <span className="alert-icon" aria-hidden="true">!</span>
      <span>{error.message ?? String(error)}</span>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function FormError({ error }) {
  return error ? (
    <p className="form-error" role="alert">
      {error.message ?? String(error)}
    </p>
  ) : null;
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}
