import { useState } from 'react';
import { api } from '../api.js';
import { CategoryForm } from '../components/forms.jsx';
import { Empty, ErrorBox, Swatch } from '../components/ui.jsx';
import { formatCents } from '../format.js';
import { CATEGORY_COLORS, categoryTree, useCategories } from '../hooks.js';

const STARTERS = ['Housing', 'Groceries', 'Transport', 'Utilities', 'Fun', 'Savings'];

export default function Categories() {
  const categories = useCategories();
  const [form, setForm] = useState(null); // { category } or { parentId } or null
  const [seedError, setSeedError] = useState(null);
  const [seeding, setSeeding] = useState(false);

  const cats = categories.data ?? [];
  const tree = categoryTree(cats);
  const budgeted = tree.reduce((s, c) => s + (c.monthlyBudgetCents ?? 0), 0);

  const addStarters = async () => {
    setSeeding(true);
    setSeedError(null);
    try {
      for (const [i, name] of STARTERS.entries()) {
        await api.post('/categories', { name, color: CATEGORY_COLORS[i], sortOrder: i });
      }
    } catch (err) {
      setSeedError(err);
    }
    setSeeding(false);
    categories.reload();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Categories</h1>
          <p className="muted">
            Each top-level category is an envelope with an optional monthly budget. Subcategories split it up further and
            count toward it.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setForm({})}>
          + Add category
        </button>
      </div>

      <ErrorBox error={categories.error} onRetry={categories.reload} />
      <ErrorBox error={seedError} />

      {categories.data && tree.length === 0 && (
        <section className="card">
          <Empty title="No categories yet">
            <p>Start from a common set and rename or budget them afterwards, or add your own.</p>
            <button type="button" className="btn btn-primary" onClick={addStarters} disabled={seeding}>
              {seeding ? 'Adding…' : `Add ${STARTERS.join(', ')}`}
            </button>
          </Empty>
        </section>
      )}

      {tree.length > 0 && (
        <>
          <p className="summary-line">
            <strong>{formatCents(budgeted)}</strong> budgeted each month across {tree.length}{' '}
            {tree.length === 1 ? 'category' : 'categories'}
          </p>
          <ul className="category-list">
            {tree.map((c) => (
              <li key={c.id} className="card category-card">
                <div className="category-main">
                  <span className="category-name">
                    <Swatch color={c.color} />
                    {c.name}
                  </span>
                  <span className="category-budget">
                    {c.monthlyBudgetCents != null ? (
                      <>
                        {formatCents(c.monthlyBudgetCents)}
                        <span className="muted"> / month</span>
                      </>
                    ) : (
                      <span className="muted">No limit</span>
                    )}
                  </span>
                  <div className="actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({ parentId: c.id })}>
                      + Subcategory
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({ category: c })}>
                      Edit
                    </button>
                  </div>
                </div>
                {c.children.length > 0 && (
                  <ul className="subcategories" aria-label={`${c.name} subcategories`}>
                    {c.children.map((ch) => (
                      <li key={ch.id}>
                        <button type="button" className="chip chip-button" onClick={() => setForm({ category: ch })}>
                          <Swatch color={ch.color} />
                          {ch.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {form && (
        <CategoryForm
          category={form.category}
          defaultParentId={form.parentId ?? null}
          categories={cats}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            categories.reload();
          }}
        />
      )}
    </>
  );
}
