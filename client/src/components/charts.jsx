import { useState } from 'react';
import { formatCents, formatCompact, formatMonth, shortMonth } from '../format.js';

// How a category is doing against its monthly budget. The fill shows the
// state (on track, close to the limit, over) and the text below repeats it in
// words, so color never carries the meaning alone.
export function BudgetMeter({ spentCents, budgetCents, label }) {
  if (!budgetCents) return null;
  const ratio = spentCents / budgetCents;
  const state = ratio > 1 ? 'over' : ratio >= 0.9 ? 'near' : 'ok';
  const left = budgetCents - spentCents;
  return (
    <div className="meter-wrap">
      <div
        className={`meter meter-${state}`}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={budgetCents}
        aria-valuenow={Math.max(0, Math.min(spentCents, budgetCents))}
        aria-valuetext={`${formatCents(spentCents)} of ${formatCents(budgetCents)}`}
      >
        <div className="meter-fill" style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }} />
      </div>
      <p className={`meter-note meter-note-${state}`}>
        {state === 'over' && (
          <>
            <span className="status-icon" aria-hidden="true">▲</span>Over by {formatCents(-left)}
          </>
        )}
        {state === 'near' && (
          <>
            <span className="status-icon" aria-hidden="true">●</span>
            {left === 0 ? 'Fully spent' : `${formatCents(left)} left, nearly there`}
          </>
        )}
        {state === 'ok' && <>{formatCents(left)} left</>}
      </p>
    </div>
  );
}

// Round the axis top up to 4 clean steps (1, 2, 2.5 or 5 × a power of ten).
function niceScale(maxCents) {
  const dollars = Math.max(maxCents / 100, 100); // an empty chart still gets a readable $0–$100 axis
  const raw = dollars / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const steps = Math.ceil(dollars / step);
  return {
    max: step * steps * 100,
    ticks: Array.from({ length: steps + 1 }, (_, i) => i * step * 100),
  };
}

// Column with a 4px rounded top and a square base.
function columnPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
}

const SERIES = [
  { key: 'incomeCents', name: 'Income', cls: 'series-income' },
  { key: 'spentCents', name: 'Spending', cls: 'series-spending' },
];

// Income against spending for the last six months, one pair of columns per month.
export function TrendChart({ trend }) {
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);

  const W = 640;
  const H = 230;
  const m = { t: 14, r: 8, b: 28, l: 60 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  const { max, ticks } = niceScale(Math.max(...trend.flatMap((t) => [t.incomeCents, t.spentCents])));
  const y = (v) => m.t + ph - (Math.max(0, v) / max) * ph;
  const band = pw / trend.length;
  const barW = Math.min(24, (band - 2 - 20) / 2);
  const groupW = barW * 2 + 2;
  const last = trend.length - 1;

  return (
    <div className="chart">
      <div className="chart-head">
        <ul className="legend" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key}>
              <span className={`legend-key ${s.cls}`} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {asTable ? (
        <table className="table table-compact">
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col" className="num">Income</th>
              <th scope="col" className="num">Spending</th>
              <th scope="col" className="num">Net</th>
            </tr>
          </thead>
          <tbody>
            {trend.map((t) => (
              <tr key={t.month}>
                <th scope="row">{formatMonth(t.month)}</th>
                <td className="num">{formatCents(t.incomeCents)}</td>
                <td className="num">{formatCents(t.spentCents)}</td>
                <td className="num">{formatCents(t.incomeCents - t.spentCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="chart-plot">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Income and spending, last six months. Use Show table for the numbers.">
            {ticks.map((t) => (
              <g key={t}>
                <line className={t === 0 ? 'axis-base' : 'grid'} x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} />
                <text className="tick" x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {formatCompact(t)}
                </text>
              </g>
            ))}
            {trend.map((t, i) => {
              const x0 = m.l + i * band + (band - groupW) / 2;
              return (
                <g
                  key={t.month}
                  tabIndex={0}
                  className="chart-group"
                  aria-label={`${formatMonth(t.month)}: income ${formatCents(t.incomeCents)}, spending ${formatCents(t.spentCents)}`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                >
                  <rect className={`hit${hover === i ? ' hit-active' : ''}`} x={m.l + i * band} y={m.t} width={band} height={ph} rx="6" />
                  {SERIES.map((s, j) => (
                    <path
                      key={s.key}
                      className={s.cls}
                      d={columnPath(x0 + j * (barW + 2), y(t[s.key]), barW, y(0) - y(t[s.key]))}
                    />
                  ))}
                  <text
                    className={`tick${i === last ? ' tick-strong' : ''}`}
                    x={m.l + i * band + band / 2}
                    y={H - 8}
                    textAnchor="middle"
                  >
                    {shortMonth(t.month)}
                  </text>
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div
              className="tooltip"
              // Beside the hovered month, on whichever side has more room.
              style={
                hover < trend.length / 2
                  ? { left: `${((m.l + (hover + 1) * band) / W) * 100}%`, top: `${(m.t / H) * 100}%`, transform: 'translateX(4px)' }
                  : {
                      left: `${((m.l + hover * band) / W) * 100}%`,
                      top: `${(m.t / H) * 100}%`,
                      transform: 'translateX(calc(-100% - 4px))',
                    }
              }
              role="status"
            >
              <p className="tooltip-title">{formatMonth(trend[hover].month)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="tooltip-row">
                  <span className={`legend-key ${s.cls}`} aria-hidden="true" />
                  <span>{s.name}</span>
                  <strong>{formatCents(trend[hover][s.key])}</strong>
                </p>
              ))}
              <p className="tooltip-row tooltip-net">
                <span />
                <span>Net</span>
                <strong>{formatCents(trend[hover].incomeCents - trend[hover].spentCents)}</strong>
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
