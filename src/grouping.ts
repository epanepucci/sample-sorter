import type { SampleRow } from './types';

export interface GroupNode {
  key: string;
  column: number;
  value: string;
  depth: number;
  rows: SampleRow[];
  children: GroupNode[] | null;
}

/** Nested groups by the given column indices, preserving first-appearance order. */
export function buildGroups(rows: SampleRow[], columns: number[], depth = 0, parentKey = ''): GroupNode[] {
  const col = columns[depth];
  const byValue = new Map<string, SampleRow[]>();
  for (const r of rows) {
    const v = r.values[col] ?? '';
    let list = byValue.get(v);
    if (!list) byValue.set(v, (list = []));
    list.push(r);
  }
  return [...byValue].map(([value, groupRows]) => {
    const key = `${parentKey}/${col}=${value}`;
    return {
      key,
      column: col,
      value,
      depth,
      rows: groupRows,
      children: depth + 1 < columns.length ? buildGroups(groupRows, columns, depth + 1, key) : null,
    };
  });
}

/** Rows in the order they appear in the grouped view (ignoring collapse state). */
export function orderedRows(groups: GroupNode[]): SampleRow[] {
  return groups.flatMap((g) => (g.children ? orderedRows(g.children) : g.rows));
}

export type Item =
  | { kind: 'group'; node: GroupNode }
  | { kind: 'row'; row: SampleRow; depth: number };

export function flatten(groups: GroupNode[], collapsed: ReadonlySet<string>, out: Item[] = []): Item[] {
  for (const g of groups) {
    out.push({ kind: 'group', node: g });
    if (collapsed.has(g.key)) continue;
    if (g.children) flatten(g.children, collapsed, out);
    else for (const row of g.rows) out.push({ kind: 'row', row, depth: g.depth + 1 });
  }
  return out;
}
