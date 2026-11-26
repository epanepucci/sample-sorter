import type { Dataset, SampleRow } from './types';

export interface State {
  dataset: Dataset | null;
  past: SampleRow[][];
  future: SampleRow[][];
}

/** column index -> new value */
export type Changes = Record<number, string>;

export type Action =
  | { type: 'load'; dataset: Dataset }
  | { type: 'edit'; ids: ReadonlySet<string>; changes: Changes }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY_LIMIT = 200;

export const initialState: State = { dataset: null, past: [], future: [] };

export function reducer(state: State, action: Action): State {
  const ds = state.dataset;
  switch (action.type) {
    case 'load':
      return { dataset: action.dataset, past: [], future: [] };
    case 'edit': {
      if (!ds) return state;
      const entries = Object.entries(action.changes).map(([k, v]) => [Number(k), v] as const);
      let changed = false;
      const rows = ds.rows.map((r) => {
        if (!action.ids.has(r.id)) return r;
        if (entries.every(([c, v]) => r.values[c] === v)) return r;
        changed = true;
        const values = [...r.values];
        for (const [c, v] of entries) values[c] = v;
        return { ...r, values };
      });
      if (!changed) return state;
      return {
        dataset: { ...ds, rows },
        past: [...state.past, ds.rows].slice(-HISTORY_LIMIT),
        future: [],
      };
    }
    case 'undo': {
      if (!ds || !state.past.length) return state;
      const prev = state.past[state.past.length - 1];
      return {
        dataset: { ...ds, rows: prev },
        past: state.past.slice(0, -1),
        future: [ds.rows, ...state.future],
      };
    }
    case 'redo': {
      if (!ds || !state.future.length) return state;
      const [next, ...rest] = state.future;
      return { dataset: { ...ds, rows: next }, past: [...state.past, ds.rows], future: rest };
    }
  }
}
