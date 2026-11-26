import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSampleCsv, serializeSampleCsv } from './csv';
import { buildGroups } from './grouping';
import { reducer, initialState } from './state';
import { findColumn } from './types';

const text = readFileSync(new URL('../example_sampleInfoList_diffplan.csv', import.meta.url), 'utf8');

describe('sample csv', () => {
  const ds = parseSampleCsv(text, 'x.csv');

  it('parses header and rows', () => {
    expect(ds.columns).toHaveLength(32);
    expect(ds.columns[0]).toBe('parcel name');
    expect(ds.rows).toHaveLength(112);
    expect(ds.rows[0].values.slice(0, 6)).toEqual(['Dewar1', 'MX-001', 'Unipuck', '1', 'bo', 'SampleA01']);
  });

  it('round-trips byte-for-byte', () => {
    expect(serializeSampleCsv(ds)).toBe(text);
  });

  it('groups by parcel and container', () => {
    const g = buildGroups(ds.rows, [findColumn(ds.columns, 'parcel name'), findColumn(ds.columns, 'container name')]);
    expect(g).toHaveLength(1);
    expect(g[0].children).toHaveLength(7);
    expect(g[0].children!.every((c) => c.rows.length === 16)).toBe(true);
  });

  it('bulk-edits selected rows with undo', () => {
    let s = reducer(initialState, { type: 'load', dataset: ds });
    const ids = new Set(ds.rows.slice(0, 16).map((r) => r.id));
    const res = findColumn(ds.columns, 'aimed Resolution');
    s = reducer(s, { type: 'edit', ids, changes: { [res]: '2.0' } });
    expect(s.dataset!.rows.filter((r) => r.values[res] === '2.0')).toHaveLength(16);
    s = reducer(s, { type: 'undo' });
    expect(s.dataset!.rows.every((r) => r.values[res] === '1.5')).toBe(true);
  });

  it('handles quoted values containing commas', () => {
    const d = parseSampleCsv('#parcel name, container name, comments\nP,C,"a, b"\n');
    expect(d.rows[0].values).toEqual(['P', 'C', 'a, b']);
    expect(serializeSampleCsv(d)).toContain('"a, b"');
  });
});
