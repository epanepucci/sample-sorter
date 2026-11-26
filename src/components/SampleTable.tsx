import { useEffect, useMemo, useRef, useState } from 'react';
import { buildGroups, flatten, orderedRows, type GroupNode, type Item } from '../grouping';
import type { SampleRow } from '../types';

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
  const { columns, visibleColumns, rows, groupColumns, collapsed, selected, onSelectionChange } = props;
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

  const clickRow = (e: React.MouseEvent, row: SampleRow) => {
    if (e.shiftKey && anchor.current) {
      const a = ordered.findIndex((r) => r.id === anchor.current);
      const b = ordered.findIndex((r) => r.id === row.id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        setMany(ordered.slice(lo, hi + 1).map((r) => r.id), true);
        return;
      }
    }
    anchor.current = row.id;
    setMany([row.id], !selected.has(row.id));
  };

  const groupState = (g: GroupNode) => {
    const n = g.rows.reduce((acc, r) => acc + (selected.has(r.id) ? 1 : 0), 0);
    return { n, all: n === g.rows.length && n > 0, some: n > 0 };
  };

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someSelected = rows.some((r) => selected.has(r.id));
  const span = visibleColumns.length + 1;

  return (
    <div className="table-wrap">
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
                onMouseDown={(e) => e.shiftKey && e.preventDefault()}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('input[type=text]')) return;
                  clickRow(e, row);
                }}
              >
                <td className="col-check" style={{ paddingLeft: 8 + depth * 20 }}>
                  <Checkbox checked={isSel} label={`Select ${row.values.join(' ')}`} />
                </td>
                {visibleColumns.map((c) =>
                  editing?.rowId === row.id && editing.column === c ? (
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
                      title="Double-click to edit"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditing({ rowId: row.id, column: c });
                      }}
                    >
                      {row.values[c]}
                    </td>
                  ),
                )}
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
