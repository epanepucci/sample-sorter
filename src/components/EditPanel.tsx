import { useMemo, useState } from 'react';
import type { Changes } from '../state';
import type { SampleRow } from '../types';

interface Props {
  columns: string[];
  allRows: SampleRow[];
  selectedRows: SampleRow[];
  onApply: (changes: Changes) => void;
  onClearSelection: () => void;
}

/** Edit any column across all selected rows at once. Only fields you touch are written. */
export function EditPanel({ columns, allRows, selectedRows, onApply, onClearSelection }: Props) {
  const [draft, setDraft] = useState<Changes>({});
  const [fieldFilter, setFieldFilter] = useState('');

  const distinct = useMemo(
    () => columns.map((_, c) => [...new Set(selectedRows.map((r) => r.values[c]))]),
    [columns, selectedRows],
  );
  // Suggestions: values already used anywhere in the file for that column.
  const suggestions = useMemo(
    () => columns.map((_, c) => [...new Set(allRows.map((r) => r.values[c]).filter(Boolean))].slice(0, 100)),
    [columns, allRows],
  );

  const changedCount = Object.keys(draft).length;
  const n = selectedRows.length;

  if (n === 0) {
    return (
      <aside className="edit-panel edit-panel--empty">
        <h2>Edit samples</h2>
        <p>Select rows or whole groups to edit their values together.</p>
        <ul className="hints">
          <li>Click a row or checkbox to toggle it</li>
          <li>Drag across rows, or shift-click, to select a range</li>
          <li>Group checkboxes select every sample in the group</li>
          <li>Double-click a cell to edit just that value</li>
        </ul>
      </aside>
    );
  }

  const apply = () => {
    onApply(draft);
    setDraft({});
  };

  const q = fieldFilter.trim().toLowerCase();

  return (
    <aside className="edit-panel">
      <div className="edit-panel__head">
        <h2>
          Edit {n} sample{n === 1 ? '' : 's'}
        </h2>
        <button type="button" className="link-button" onClick={onClearSelection}>
          Deselect
        </button>
      </div>
      <input
        className="field-filter"
        type="search"
        placeholder="Find field…"
        value={fieldFilter}
        onChange={(e) => setFieldFilter(e.target.value)}
      />
      <form
        className="edit-fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (changedCount) apply();
        }}
      >
        {columns.map((name, c) => {
          if (q && !name.toLowerCase().includes(q)) return null;
          const vals = distinct[c];
          const mixed = vals.length > 1;
          const isChanged = c in draft;
          const value = isChanged ? draft[c] : mixed ? '' : vals[0] ?? '';
          return (
            <label key={c} className={'field' + (isChanged ? ' field--changed' : '')}>
              <span className="field__name">
                {name}
                {mixed && !isChanged && (
                  <span className="field__mixed" title={vals.slice(0, 20).map((v) => v || '(empty)').join('\n')}>
                    {vals.length} values
                  </span>
                )}
              </span>
              <span className="field__input">
                <input
                  type="text"
                  list={`sugg-${c}`}
                  value={value}
                  placeholder={mixed ? '(mixed)' : ''}
                  onChange={(e) => setDraft({ ...draft, [c]: e.target.value })}
                />
                {isChanged && (
                  <button
                    type="button"
                    className="revert"
                    title="Revert this field"
                    onClick={() => {
                      const { [c]: _, ...rest } = draft;
                      setDraft(rest);
                    }}
                  >
                    ↺
                  </button>
                )}
              </span>
              <datalist id={`sugg-${c}`}>
                {suggestions[c].map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
          );
        })}
        <div className="edit-panel__actions">
          <button type="button" disabled={!changedCount} onClick={() => setDraft({})}>
            Reset
          </button>
          <button type="submit" className="primary" disabled={!changedCount}>
            Apply {changedCount || ''} change{changedCount === 1 ? '' : 's'} to {n} row{n === 1 ? '' : 's'}
          </button>
        </div>
      </form>
    </aside>
  );
}
