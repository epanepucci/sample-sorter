import { useEffect, useMemo, useRef, useState } from 'react';
import { buildGroups, flatten, orderedRows, type GroupNode, type Item } from '../grouping';
import type { SampleRow } from '../types';
import { cellKey, type ValidationResult } from '../validation';

interface Props {
  columns: string[];
  visibleColumns: number[];
  rows: SampleRow[];
  groupColumns: number[];
  collapsed: ReadonlySet<string>;
  onToggleCollapse: (key: string) => void;
  selected: ReadonlySet<string>;
  onSelectionChange: (next: Set<string>) => void;
  onEditCell: (rowId: string, column: number, value: string) => void;
  validation: ValidationResult;
}

function Checkbox({ checked, indeterminate, label }: { checked: boolean; indeterminate?: boolean; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate && !checked;
  }, [indeterminate, checked]);
  // Clicks are handled by the enclosing row/cell so shift-click works uniformly.
  return <input ref={ref} type="checkbox" checked={checked} onChange={() => {}} aria-label={label} />;
}

export function SampleTable(props: Props) {
  const { columns, visibleColumns, rows, groupColumns, collapsed, selected, onSelectionChange, validation } = props;
  const [editing, setEditing] = useState<{ rowId: string; column: number } | null>(null);
  const anchor = useRef<string | null>(null);

  const groups = useMemo(
    () => (groupColumns.length ? buildGroups(rows, groupColumns) : null),
    [rows, groupColumns],
  );
  const ordered = useMemo(() => (groups ? orderedRows(groups) : rows), [groups, rows]);
  const items: Item[] = useMemo(
    () => (groups ? flatten(groups, collapsed) : rows.map((row) => ({ kind: 'row' as const, row, depth: 0 }))),
    [groups, collapsed, rows],
  );

  const setMany = (ids: string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    onSelectionChange(next);
  };

  const rangeIds = (list: SampleRow[], fromId: string, toId: string) => {
    const a = list.findIndex((r) => r.id === fromId);
    const b = list.findIndex((r) => r.id === toId);
    if (a < 0 || b < 0) return null;
    const [lo, hi] = a < b ? [a, b] : [b, a];
    return list.slice(lo, hi + 1).map((r) => r.id);
  };

  /** Toggle (click), extend (shift-click) or start a drag-selection. */
  const pressRow = (e: React.MouseEvent, row: SampleRow) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('input[type=text]')) return;
    e.preventDefault(); // no text selection while dragging
    (document.activeElement as HTMLElement | null)?.blur(); // preventDefault would otherwise keep an open cell editor focused
    if (e.shiftKey && anchor.current) {
      const ids = rangeIds(ordered, anchor.current, row.id);
      if (ids) return setMany(ids, true);
    }
    anchor.current = row.id;
    const add = !selected.has(row.id);
    drag.current = { anchorId: row.id, base: new Set(selected), add, lastId: row.id, x: e.clientX, y: e.clientY };
    setMany([row.id], add);
  };

  // Drag-selection: every row between the pressed row and the row under the pointer takes the
  // pressed row's new state (select or deselect). Auto-scrolls near the top/bottom edge.
  const drag = useRef<{ anchorId: string; base: Set<string>; add: boolean; lastId: string; x: number; y: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ ordered, onSelectionChange, rangeIds });
  latest.current = { ordered, onSelectionChange, rangeIds };

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = 0;
      const d = drag.current;
      const wrap = wrapRef.current;
      if (!d || !wrap) return;
      const rect = wrap.getBoundingClientRect();
      const top = rect.top + (wrap.querySelector('thead')?.getBoundingClientRect().height ?? 0);
      const edge = 32;
      const dy = d.y < top + edge ? d.y - (top + edge) : d.y > rect.bottom - edge ? d.y - (rect.bottom - edge) : 0;
      if (dy) wrap.scrollTop += Math.round(dy / 3);

      // Probe for the row under the pointer, clamped into the table body so autoscroll keeps selecting.
      const x = Math.min(Math.max(d.x, rect.left + 1), rect.right - 20);
      const y = Math.min(Math.max(d.y, top + 1), rect.bottom - 1);
      const id = document.elementFromPoint(x, y)?.closest<HTMLElement>('tr[data-row-id]')?.dataset.rowId;
      if (id && id !== d.lastId) {
        d.lastId = id;
        const { ordered, onSelectionChange, rangeIds } = latest.current;
        const ids = rangeIds(ordered, d.anchorId, id);
        if (ids) {
          const next = new Set(d.base);
          for (const i of ids) d.add ? next.add(i) : next.delete(i);
          onSelectionChange(next);
        }
      }
      if (dy) raf = requestAnimationFrame(tick);
    };
    const move = (e: MouseEvent) => {
      if (!drag.current) return;
      drag.current.x = e.clientX;
      drag.current.y = e.clientY;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const up = () => {
      drag.current = null;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      cancelAnimationFrame(raf);
    };
  }, []);

  const groupState = (g: GroupNode) => {
    const n = g.rows.reduce((acc, r) => acc + (selected.has(r.id) ? 1 : 0), 0);
    let errors = 0;
    let warnings = 0;
    for (const r of g.rows) {
      for (const i of validation.byRow.get(r.id) ?? []) i.severity === 'error' ? errors++ : warnings++;
    }
    return { n, all: n === g.rows.length && n > 0, some: n > 0, errors, warnings };
  };

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someSelected = rows.some((r) => selected.has(r.id));
  const span = visibleColumns.length + 1;

  return (
    <div className="table-wrap" ref={wrapRef}>
      <table className="samples">
        <thead>
          <tr>
            <th className="col-check" onClick={() => setMany(rows.map((r) => r.id), !allSelected)}>
              <Checkbox checked={allSelected} indeterminate={someSelected} label="Select all" />
            </th>
            {visibleColumns.map((c) => (
              <th key={c}>{columns[c]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            if (item.kind === 'group') {
              const g = item.node;
              const s = groupState(g);
              const isCollapsed = collapsed.has(g.key);
              return (
                <tr key={g.key} className={`group-row depth-${g.depth}`}>
                  <td className="col-check" onClick={() => setMany(g.rows.map((r) => r.id), !s.all)}>
                    <Checkbox checked={s.all} indeterminate={s.some} label={`Select group ${g.value}`} />
                  </td>
                  <td colSpan={span - 1}>
                    <div className="group-label" style={{ paddingLeft: g.depth * 20 }}>
                      <button
                        type="button"
                        className="caret"
                        aria-expanded={!isCollapsed}
                        onClick={() => props.onToggleCollapse(g.key)}
                      >
                        {isCollapsed ? '▸' : '▾'}
                      </button>
                      <span className="group-label__field">{columns[g.column]}</span>
                      <strong>{g.value || <em>(empty)</em>}</strong>
                      <span className="badge">
                        {g.rows.length} sample{g.rows.length === 1 ? '' : 's'}
                        {s.n > 0 && ` · ${s.n} selected`}
                      </span>
                      {s.errors > 0 && <span className="badge badge--error">{s.errors} error{s.errors === 1 ? '' : 's'}</span>}
                      {s.warnings > 0 && (
                        <span className="badge badge--warning">{s.warnings} warning{s.warnings === 1 ? '' : 's'}</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            }
            const { row, depth } = item;
            const isSel = selected.has(row.id);
            return (
              <tr
                key={row.id}
                className={isSel ? 'row selected' : 'row'}
                data-row-id={row.id}
                onMouseDown={(e) => pressRow(e, row)}
                onClick={(e) => {
                  // Keyboard activation of the checkbox (mouse clicks are handled on mousedown).
                  if (e.detail === 0 && !(e.target as HTMLElement).closest('input[type=text]')) {
                    anchor.current = row.id;
                    setMany([row.id], !selected.has(row.id));
                  }
                }}
              >
                <td className="col-check" style={{ paddingLeft: 8 + depth * 20 }}>
                  <Checkbox checked={isSel} label={`Select ${row.values.join(' ')}`} />
                </td>
                {visibleColumns.map((c) => {
                  const issues = validation.byCell.get(cellKey(row.id, c));
                  const sev = issues && (issues.some((i) => i.severity === 'error') ? 'error' : 'warning');
                  return editing?.rowId === row.id && editing.column === c ? (
                    <td key={c} className="editing">
                      <CellEditor
                        initial={row.values[c]}
                        onDone={(value) => {
                          setEditing(null);
                          if (value !== null && value !== row.values[c]) props.onEditCell(row.id, c, value);
                        }}
                      />
                    </td>
                  ) : (
                    <td
                      key={c}
                      className={sev ? `cell-${sev}` : undefined}
                      title={issues ? issues.map((i) => `${i.severity === 'error' ? '✖' : '⚠'} ${i.message}`).join('\n') : 'Double-click to edit'}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditing({ rowId: row.id, column: c });
                      }}
                    >
                      {row.values[c]}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="empty-note">No samples match the current filter.</p>}
    </div>
  );
}

function CellEditor({ initial, onDone }: { initial: string; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      type="text"
      autoFocus
      value={value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value);
        if (e.key === 'Escape') finish(null);
      }}
    />
  );
}
