import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api.js';
import { EntryForm, SourceForm } from '../components/forms.jsx';
import { Empty, ErrorBox, MonthPicker } from '../components/ui.jsx';
import { formatCents, formatDate } from '../format.js';
import { useLoad, useMonth } from '../hooks.js';

const SCHEDULE = {
  weekly: 'Weekly',
  biweekly: 'Every two weeks',
  monthly: 'Monthly',
  manual: 'Logged by hand',
};

export default function Income() {
  const [month, setMonth] = useMonth();
  const [params, setParams] = useSearchParams();
  const sources = useLoad(() => api.get('/income/sources'), []);
  const entries = useLoad(() => api.get(`/income/entries?month=${month}`), [month]);
  const [sourceForm, setSourceForm] = useState(null); // { source } or {}
  const [entryForm, setEntryForm] = useState(null); // { entry } or { sourceId }
  const [toggleError, setToggleError] = useState(null);

  // The dashboard's "Log income" reminder links here with ?log=<source id>.
  useEffect(() => {
    const log = params.get('log');
    if (log && sources.data) {
      setEntryForm({ sourceId: Number(log) });
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('log');
          return next;
        },
        { replace: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, sources.data]);

  const list = sources.data ?? [];
  const byId = new Map(list.map((s) => [s.id, s]));
  const rows = entries.data ?? [];
  const total = rows.reduce((s, e) => s + e.amountCents, 0);

  const refresh = () => {
    sources.reload();
    entries.reload();
  };

  const setActive = async (source, active) => {
    setToggleError(null);
    try {
      await api.patch(`/income/sources/${source.id}`, { active });
      refresh();
    } catch (err) {
      setToggleError(err);
    }
  };

  return (
    <>
      <div className="page-head">
        <MonthPicker month={month} onChange={setMonth} />
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={() => setSourceForm({})}>
            + Income source
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setEntryForm({})} disabled={!sources.data}>
            + Log income
          </button>
        </div>
      </div>

      <ErrorBox error={sources.error ?? entries.error} onRetry={refresh} />
      <ErrorBox error={toggleError} />

      <div className="grid-2 grid-2-narrow">
        <section className="card">
          <div className="card-head">
            <h2>Sources</h2>
          </div>
          {sources.data && list.length === 0 ? (
            <Empty title="No income sources yet">
              <p>Add a salary to log each payday automatically, or a manual source for wages and side work that vary.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setSourceForm({})}>
                Add a source
              </button>
            </Empty>
          ) : (
            <ul className="sources">
              {list.map((s) => (
                <li key={s.id} className={`source${s.active ? '' : ' paused'}`}>
                  <div className="source-main">
                    <p className="source-name">
                      {s.name}
                      {!s.active && <span className="chip">Paused</span>}
                    </p>
                    <p className="muted source-meta">
                      {SCHEDULE[s.cadence]}
                      {s.amountCents && <> · {formatCents(s.amountCents)}</>}
                      {s.nextDate && <> · next {formatDate(s.nextDate, { year: true })}</>}
                    </p>
                  </div>
                  <div className="actions">
                    {s.cadence === 'manual' && s.active && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEntryForm({ sourceId: s.id })}>
                        Log
                      </button>
                    )}
                    {s.cadence !== 'manual' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(s, !s.active)}>
                        {s.active ? 'Pause' : 'Resume'}
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSourceForm({ source: s })}>
                      Edit
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card card-flush">
          <div className="card-head card-head-padded">
            <h2>Received this month</h2>
            <p className="card-total">{formatCents(total)}</p>
          </div>
          {entries.data && rows.length === 0 ? (
            <Empty title="No income logged for this month" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Source</th>
                  <th scope="col">Note</th>
                  <th scope="col" className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{formatDate(e.date)}</td>
                    <td>
                      <button type="button" className="row-link" onClick={() => setEntryForm({ entry: e })}>
                        {byId.get(e.sourceId)?.name ?? 'Other'}
                      </button>
                      {e.auto && <span className="chip chip-quiet">auto</span>}
                    </td>
                    <td className="muted">{e.note}</td>
                    <td className="num">{formatCents(e.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {sourceForm && (
        <SourceForm
          source={sourceForm.source}
          onClose={() => setSourceForm(null)}
          onSaved={() => {
            setSourceForm(null);
            refresh();
          }}
        />
      )}
      {entryForm && (
        <EntryForm
          entry={entryForm.entry}
          sources={list}
          month={month}
          defaultSourceId={entryForm.sourceId ?? null}
          onClose={() => setEntryForm(null)}
          onSaved={() => {
            setEntryForm(null);
            entries.reload();
          }}
        />
      )}
    </>
  );
}

