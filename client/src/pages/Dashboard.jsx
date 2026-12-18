import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { BudgetMeter, TrendChart } from '../components/charts.jsx';
import { TransactionForm } from '../components/forms.jsx';
import { Empty, ErrorBox, MonthPicker, Swatch } from '../components/ui.jsx';
import { currentMonth, formatCents, formatDate } from '../format.js';
import { useCategories, useLoad, useMonth } from '../hooks.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Dashboard() {
  const [month, setMonth] = useMonth();
  const summary = useLoad(() => api.get(`/summary?month=${month}`), [month]);
  const recent = useLoad(() => api.get(`/transactions?month=${month}`), [month]);
  const categories = useCategories();
  const [adding, setAdding] = useState(false);

  const s = summary.data;
  const catById = new Map((categories.data ?? []).map((c) => [c.id, c]));
  const withMonth = (params = {}) => {
    const q = new URLSearchParams(params);
    if (month !== currentMonth()) q.set('month', month);
    const str = q.toString();
    return str ? `?${str}` : '';
  };
  const refresh = () => {
    summary.reload();
    recent.reload();
  };

  return (
    <>
      <div className="page-head">
        <MonthPicker month={month} onChange={setMonth} />
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)} disabled={!categories.data}>
          + Add transaction
        </button>
      </div>

      <ErrorBox error={summary.error} onRetry={summary.reload} />

      {s && (
        <>
          {(s.uncategorized.count > 0 || s.manualReminders.length > 0) && (
            <div className="alerts">
              {s.uncategorized.count > 0 && (
                <div className="alert alert-warning">
                  <span className="alert-icon" aria-hidden="true">!</span>
                  <span>
                    <strong>Needs a category:</strong> {plural(s.uncategorized.count, 'transaction')} (
                    {formatCents(s.uncategorized.spentCents)}) aren't in any envelope yet.
                  </span>
                  <Link className="btn btn-ghost btn-sm" to={`/transactions${withMonth({ category: 'uncategorized' })}`}>
                    Sort them
                  </Link>
                </div>
              )}
              {s.manualReminders.map((r) => (
                <div key={r.id} className="alert alert-info">
                  <span className="alert-icon" aria-hidden="true">i</span>
                  <span>
                    No income logged from <strong>{r.name}</strong> this month yet.
                  </span>
                  <Link className="btn btn-ghost btn-sm" to={`/income${withMonth({ log: r.id })}`}>
                    Log income
                  </Link>
                </div>
              ))}
            </div>
          )}

          <section className="overview">
            <div className="hero card">
              <p className="stat-label">Left to spend</p>
              <p className={`hero-value${s.incomeCents - s.spentCents < 0 ? ' negative' : ''}`}>
                {formatCents(s.incomeCents - s.spentCents)}
              </p>
              <p className="stat-sub">
                {formatCents(s.incomeCents)} received, {formatCents(s.spentCents)} spent
                {s.expectedIncomeCents > 0 && <> · {formatCents(s.expectedIncomeCents)} more expected</>}
              </p>
            </div>
            <StatTile label="Income received" value={s.incomeCents} sub={plural(s.incomeCount, 'payment')} />
            <StatTile label="Spent" value={s.spentCents} sub={plural(s.transactionCount, 'transaction')} />
            <BudgetedTile summary={s} />
          </section>

          <div className="grid-2">
            <section className="card">
              <div className="card-head">
                <h2>Envelopes</h2>
                <Link to={`/categories${withMonth()}`} className="btn btn-ghost btn-sm">
                  Manage
                </Link>
              </div>
              {s.categories.length === 0 ? (
                <Empty title="No categories yet">
                  <p>
                    Categories are your envelopes: rent, groceries, fun money.{' '}
                    <Link to="/categories">Set them up</Link> to see where your money goes.
                  </p>
                </Empty>
              ) : (
                <ul className="envelopes">
                  {s.categories.map((c) => (
                    <li key={c.id} className="envelope">
                      <Link to={`/transactions${withMonth({ category: c.id })}`} className="envelope-head">
                        <span className="envelope-name">
                          <Swatch color={c.color} />
                          {c.name}
                        </span>
                        <span className="envelope-amount">
                          {formatCents(c.spentCents)}
                          {c.budgetCents ? <span className="muted"> of {formatCents(c.budgetCents)}</span> : <span className="muted"> · no limit</span>}
                        </span>
                      </Link>
                      <BudgetMeter spentCents={c.spentCents} budgetCents={c.budgetCents} label={`${c.name} budget`} />
                      {c.children.some((ch) => ch.count > 0) && (
                        <p className="envelope-children">
                          {c.children
                            .filter((ch) => ch.count > 0)
                            .map((ch) => `${ch.name} ${formatCents(ch.spentCents)}`)
                            .join(' · ')}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="stack">
              <section className="card">
                <div className="card-head">
                  <h2>Income vs. spending</h2>
                </div>
                <TrendChart trend={s.trend} />
              </section>

              <section className="card">
                <div className="card-head">
                  <h2>Recent transactions</h2>
                  <Link to={`/transactions${withMonth()}`} className="btn btn-ghost btn-sm">
                    See all
                  </Link>
                </div>
                {recent.data?.length === 0 && <Empty title="Nothing spent this month yet" />}
                <ul className="recent">
                  {(recent.data ?? []).slice(0, 6).map((t) => {
                    const cat = catById.get(t.categoryId);
                    return (
                      <li key={t.id}>
                        <span className="recent-date">{formatDate(t.date)}</span>
                        <span className="recent-desc">
                          {t.description || <span className="muted">No description</span>}
                          <span className="recent-cat">
                            {cat ? (
                              <>
                                <Swatch color={cat.color} />
                                {cat.name}
                              </>
                            ) : (
                              <span className="chip chip-warning">Uncategorized</span>
                            )}
                          </span>
                        </span>
                        <span className={`num${t.amountCents < 0 ? ' credit' : ''}`}>{formatCents(-t.amountCents)}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>
        </>
      )}

      {adding && (
        <TransactionForm
          categories={categories.data ?? []}
          month={month}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}
    </>
  );
}

function StatTile({ label, value, sub }) {
  return (
    <div className="card stat">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{formatCents(value)}</p>
      {sub && <p className="stat-sub">{sub}</p>}
    </div>
  );
}

// Envelope budgeting: every dollar of income should be assigned to a category.
function BudgetedTile({ summary: s }) {
  const income = s.incomeCents + s.expectedIncomeCents;
  const unassigned = income - s.budgetedCents;
  return (
    <div className="card stat">
      <p className="stat-label">Budgeted</p>
      <p className="stat-value">{formatCents(s.budgetedCents)}</p>
      <p className={`stat-sub${unassigned < 0 ? ' text-critical' : ''}`}>
        {unassigned < 0 ? (
          <>
            <span className="status-icon" aria-hidden="true">▲</span>
            {formatCents(-unassigned)} more than income
          </>
        ) : (
          <>{formatCents(unassigned)} not yet assigned</>
        )}
      </p>
    </div>
  );
}
