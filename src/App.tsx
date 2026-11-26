import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { EditPanel } from './components/EditPanel';
import { GroupBar } from './components/GroupBar';
import { IssueList } from './components/IssueList';
import { SampleTable } from './components/SampleTable';
import { parseSampleCsv, serializeSampleCsv } from './csv';
import { initialState, reducer } from './state';
import { findColumn, GROUP_FIELDS, type GroupFieldId } from './types';
import { validate } from './validation';

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [groupBy, setGroupBy] = useState<GroupFieldId[]>(['parcel', 'container']);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [hideEmpty, setHideEmpty] = useState(true);
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const ds = state.dataset;
  const validation = useMemo(() => (ds ? validate(ds) : null), [ds]);

  const loadText = useCallback((text: string, fileName: string) => {
    try {
      const dataset = parseSampleCsv(text, fileName);
      if (!dataset.rows.length) throw new Error('No sample rows found in the file.');
      dispatch({ type: 'load', dataset });
      setSelected(new Set());
      setCollapsed(new Set());
      setIssuesOnly(false);
      setError(null);
    } catch (e) {
      setError(`Could not load ${fileName}: ${(e as Error).message}`);
    }
  }, []);

  const loadFile = useCallback(
    async (file: File) => {
      if (!/\.(csv|txt)$/i.test(file.name) && file.type && !file.type.includes('csv') && !file.type.startsWith('text/')) {
        setError(`${file.name} doesn't look like a CSV file.`);
        return;
      }
      loadText(await file.text(), file.name);
    },
    [loadText],
  );

  // Drop anywhere on the window.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current++;
      setDragging(true);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      if (--dragDepth.current <= 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void loadFile(file);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [loadFile]);

  // Undo / redo / clear selection shortcuts (outside text inputs).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
      } else if (e.key === 'Escape') {
        setSelected(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const groupColumnIndex = useMemo(() => {
    const m = new Map<GroupFieldId, number>();
    if (ds) for (const f of GROUP_FIELDS) {
      const i = findColumn(ds.columns, f.column);
      if (i >= 0) m.set(f.id, i);
    }
    return m;
  }, [ds]);

  const groupColumns = useMemo(
    () => groupBy.map((g) => groupColumnIndex.get(g)).filter((i): i is number => i !== undefined),
    [groupBy, groupColumnIndex],
  );

  const filteredRows = useMemo(() => {
    if (!ds) return [];
    const q = filter.trim().toLowerCase();
    return ds.rows.filter(
      (r) =>
        (!issuesOnly || validation?.byRow.has(r.id)) && (!q || r.values.some((v) => v.toLowerCase().includes(q))),
    );
  }, [ds, filter, issuesOnly, validation]);

  const visibleColumns = useMemo(() => {
    if (!ds) return [];
    const all = ds.columns.map((_, i) => i);
    if (!hideEmpty) return all;
    // Always show grouping columns and any column with a validation issue (e.g. a missing required value).
    const keep = new Set([...groupColumnIndex.values(), ...(validation?.issues.map((i) => i.column) ?? [])]);
    return all.filter((c) => keep.has(c) || ds.rows.some((r) => r.values[c] !== ''));
  }, [ds, hideEmpty, groupColumnIndex, validation]);

  // Scroll a row into view once it has rendered.
  useEffect(() => {
    if (!scrollTarget) return;
    document.querySelector(`tr[data-row-id="${scrollTarget}"]`)?.scrollIntoView({ block: 'center' });
    setScrollTarget(null);
  }, [scrollTarget]);

  const jumpTo = (rowId: string) => {
    if (!filteredRows.some((r) => r.id === rowId)) setFilter('');
    setCollapsed(new Set());
    setSelected(new Set([rowId]));
    setScrollTarget(rowId);
  };

  const selectedRows = useMemo(() => (ds ? ds.rows.filter((r) => selected.has(r.id)) : []), [ds, selected]);

  const exportCsv = () => {
    if (!ds) return;
    const n = validation?.errorCount ?? 0;
    if (n && !window.confirm(`The data has ${n} validation error${n === 1 ? '' : 's'}. Download anyway?`)) return;
    const blob = new Blob([serializeSampleCsv(ds)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ds.fileName;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const loadExample = async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}example.csv`);
    loadText(await res.text(), 'example_sampleInfoList_diffplan.csv');
  };

  const hiddenCount = ds ? ds.columns.length - visibleColumns.length : 0;

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Sample Sorter</h1>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv,text/plain"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadFile(f);
            e.target.value = '';
          }}
        />
        <button type="button" onClick={() => fileInput.current?.click()}>
          Upload CSV
        </button>
        {ds && (
          <>
            <span className="file-name" title={ds.fileName}>
              {ds.fileName} · {ds.rows.length} samples
            </span>
            {validation && (
              <span className="issues-anchor">
                <button
                  type="button"
                  className={`issues-summary${validation.errorCount ? ' has-errors' : validation.warningCount ? ' has-warnings' : ''}`}
                  onClick={() => setShowIssues((v) => !v)}
                  disabled={!validation.issues.length}
                  aria-expanded={showIssues}
                >
                  {validation.issues.length ? (
                    <>
                      {validation.errorCount > 0 && <span><span className="dot dot--error" /> {validation.errorCount} error{validation.errorCount === 1 ? '' : 's'}</span>}
                      {validation.warningCount > 0 && <span><span className="dot dot--warning" /> {validation.warningCount} warning{validation.warningCount === 1 ? '' : 's'}</span>}
                    </>
                  ) : (
                    '✓ No issues'
                  )}
                </button>
                {showIssues && validation.issues.length > 0 && (
                  <IssueList dataset={ds} validation={validation} onJump={jumpTo} onClose={() => setShowIssues(false)} />
                )}
              </span>
            )}
            <button type="button" onClick={() => dispatch({ type: 'undo' })} disabled={!state.past.length} title="Undo (Ctrl+Z)">
              Undo
            </button>
            <button type="button" onClick={() => dispatch({ type: 'redo' })} disabled={!state.future.length} title="Redo (Ctrl+Shift+Z)">
              Redo
            </button>
            <button type="button" className="primary" onClick={exportCsv}>
              Download CSV
            </button>
          </>
        )}
      </header>

      {error && (
        <div className="error" role="alert">
          {error}
          <button type="button" className="link-button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {!ds ? (
        <main className="empty">
          <div className="dropzone">
            <p className="dropzone__title">Drop a sample CSV here</p>
            <p>or</p>
            <div className="dropzone__actions">
              <button type="button" className="primary" onClick={() => fileInput.current?.click()}>
                Choose file…
              </button>
              <button type="button" onClick={loadExample}>
                Load example
              </button>
            </div>
          </div>
        </main>
      ) : (
        <>
          <div className="subbar">
            <GroupBar
              groupBy={groupBy}
              available={new Set(groupColumnIndex.keys())}
              onChange={(g) => {
                setGroupBy(g);
                setCollapsed(new Set());
              }}
            />
            <div className="subbar__right">
              <input
                type="search"
                className="filter"
                placeholder="Filter samples…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <label className="toggle">
                <input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} />
                Issues only
              </label>
              <label className="toggle">
                <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} />
                Hide empty columns{hideEmpty && hiddenCount > 0 ? ` (${hiddenCount})` : ''}
              </label>
            </div>
          </div>
          <main className="workspace">
            <SampleTable
              columns={ds.columns}
              visibleColumns={visibleColumns}
              rows={filteredRows}
              groupColumns={groupColumns}
              collapsed={collapsed}
              onToggleCollapse={(key) =>
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  next.has(key) ? next.delete(key) : next.add(key);
                  return next;
                })
              }
              selected={selected}
              onSelectionChange={setSelected}
              onEditCell={(id, column, value) =>
                dispatch({ type: 'edit', ids: new Set([id]), changes: { [column]: value } })
              }
              validation={validation!}
            />
            <EditPanel
              columns={ds.columns}
              allRows={ds.rows}
              selectedRows={selectedRows}
              onApply={(changes) => dispatch({ type: 'edit', ids: selected, changes })}
              onClearSelection={() => setSelected(new Set())}
              validation={validation!}
            />
          </main>
        </>
      )}

      {dragging && (
        <div className="drop-overlay">
          <div>Drop CSV to load samples</div>
        </div>
      )}
    </div>
  );
}
