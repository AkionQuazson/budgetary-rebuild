import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from './api.js';
import { currentMonth, isMonth } from './format.js';

// Runs `load` whenever `deps` change; `reload()` runs it again on demand.
// Data from the previous load stays on screen while the next one runs.
export function useLoad(load, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    load().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error) => live && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

// The month being viewed lives in the URL (?month=2026-04), so it survives
// reloads and is shared as you move between pages.
export function useMonth() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('month');
  const month = isMonth(raw) ? raw : currentMonth();
  const setMonth = useCallback(
    (m) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (m === currentMonth()) next.delete('month');
          else next.set('month', m);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [month, setMonth];
}

export function useCategories() {
  return useLoad(() => api.get('/categories'), []);
}

// Top-level categories, each with its subcategories, in display order.
export function categoryTree(categories = []) {
  return categories
    .filter((c) => c.parentId === null)
    .map((c) => ({ ...c, children: categories.filter((ch) => ch.parentId === c.id) }));
}

// Eight distinct hues in a fixed order, from the validated chart palette.
export const CATEGORY_COLORS = [
  '#257de0', '#f47230', '#00b894', '#f2a600',
  '#ee7fac', '#008a17', '#6a4ce2', '#ec4647',
];

export function nextCategoryColor(categories = []) {
  const used = new Set(categories.filter((c) => c.parentId === null).map((c) => c.color));
  return CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[categories.length % 8];
}
