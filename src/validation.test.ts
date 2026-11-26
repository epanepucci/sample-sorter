import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSampleCsv } from './csv';
import { cellViolations, crystalSystem } from './spaceGroups';
import { validate, validateField } from './validation';

const HEADER =
  '#parcel name, container name, container type, container position, protein acronym, sample acronym, pin barcode, SPG, cellA, cellB, cellC, cellAlpha, cellBeta, cellGamma, experimentType,aimed Resolution,required Resolution, beam diameter, number of positions, aimed multiplicity, aimed completeness, forced SPG, radiation sensitivity, smiles, total rot. angle, min osc. angle, observed resolution, comments,energy,transmission,exposure time,oscillation range';
const row = (o: Partial<Record<'parcel' | 'container' | 'type' | 'pos' | 'protein' | 'sample' | 'spg' | 'cell' | 'osc' | 'total', string>> = {}) =>
  [
    o.parcel ?? 'Dewar1', o.container ?? 'MX-001', o.type ?? 'Unipuck', o.pos ?? '1', o.protein ?? 'bo', o.sample ?? 'S1', '',
    o.spg ?? '', ...(o.cell ?? ',,,,,').split(','), 'Default', '1.5', '', '50', '', '', '', '', '', '',
    o.total ?? '360', '', '', '', '17', '100', '0.002', o.osc ?? '0.1',
  ].join(',');
const check = (...rows: string[]) => {
  const ds = parseSampleCsv([HEADER, ...rows].join('\n'));
  const v = validate(ds);
  return v.issues.map((i) => `${ds.columns[i.column]}: ${i.severity}: ${i.message}`);
};

describe('space groups', () => {
  it('recognises symbols in various spellings', () => {
    expect(crystalSystem('P212121')).toBe('orthorhombic');
    expect(crystalSystem('P 21 21 21')).toBe('orthorhombic');
    expect(crystalSystem('p43212')).toBe('tetragonal');
    expect(crystalSystem('P1211')).toBe('monoclinic');
    expect(crystalSystem('H3')).toBe('trigonal');
    expect(crystalSystem('R32')).toBe('rhombohedral');
    expect(crystalSystem('P-1')).toBeNull(); // centrosymmetric: not possible for proteins
    expect(crystalSystem('P21/c')).toBeNull();
  });

  it('checks cell metrics per crystal system', () => {
    const cell = (a: number, b: number, c: number, alpha: number, beta: number, gamma: number) => ({ a, b, c, alpha, beta, gamma });
    expect(cellViolations('tetragonal', cell(50, 50, 80, 90, 90, 90))).toEqual([]);
    expect(cellViolations('tetragonal', cell(50, 52, 80, 90, 90, 90)).map((v) => v.key)).toEqual(['b']);
    expect(cellViolations('hexagonal', cell(90, 90, 40, 90, 90, 90)).map((v) => v.key)).toEqual(['gamma']);
    expect(cellViolations('cubic', cell(100, 100, 100.2, 90, 90, 90))).toEqual([]); // within tolerance
    expect(cellViolations('monoclinic', cell(40, 50, 60, 90, 105, 90))).toEqual([]);
    expect(cellViolations('rhombohedral', cell(80, 80, 80, 70, 70, 70))).toEqual([]);
    expect(cellViolations('rhombohedral', cell(80, 80, 200, 90, 90, 120))).toEqual([]);
    expect(cellViolations('rhombohedral', cell(80, 81, 200, 90, 90, 90)).length).toBeGreaterThan(0);
  });
});

describe('validate', () => {
  it('finds only the duplicated SampleA050 in the example file', () => {
    const text = readFileSync(new URL('../example_sampleInfoList_diffplan.csv', import.meta.url), 'utf8');
    const ds = parseSampleCsv(text);
    const issues = validate(ds).issues;
    expect(issues.map((i) => i.message)).toEqual(Array(2).fill('Sample acronym "SampleA050" is used 2 times'));
    expect(issues.map((i) => ds.rows.find((r) => r.id === i.rowId)!.values[1])).toEqual(['MX-001', 'MX-004']);
  });

  it('flags required fields and bad names', () => {
    expect(check(row({ protein: '', sample: 'my sample' }))).toEqual([
      'protein acronym: error: Required',
      'sample acronym: error: Only letters, digits, "-" and "_" are allowed (no spaces)',
    ]);
  });

  it('flags container problems', () => {
    expect(check(row({ type: 'Spinepuck', pos: '12' }))).toEqual(['container position: error: Spinepuck has positions 1–10']);
    expect(check(row({ type: 'Box' }))[0]).toMatch(/container type: error: Unknown container type/);
    expect(check(row({ sample: 'A' }), row({ sample: 'B' }))).toEqual([
      'container position: error: Position 1 in MX-001 is used by 2 samples',
      'container position: error: Position 1 in MX-001 is used by 2 samples',
    ]);
    expect(check(row({ sample: 'A' }), row({ sample: 'B', pos: '2', parcel: 'Dewar2' }))).toHaveLength(2);
  });

  it('requires sample acronyms unique across the whole file', () => {
    const issues = check(row({ sample: 'X', protein: 'p1' }), row({ sample: 'X', protein: 'p2', container: 'MX-002' }));
    expect(issues).toEqual([
      'sample acronym: error: Sample acronym "X" is used 2 times',
      'sample acronym: error: Sample acronym "X" is used 2 times',
    ]);
  });

  it('validates the cell against the space group', () => {
    expect(check(row({ spg: 'P43212', cell: '50,50,80,90,90,90' }))).toEqual([]);
    expect(check(row({ spg: 'P43212', cell: '50,55,80,90,90,90' }))).toEqual([
      'cellB: error: P43212 (tetragonal) requires a = b',
    ]);
    expect(check(row({ spg: 'P6122', cell: '90,90,40,90,90,90' }))).toEqual([
      'cellGamma: error: P6122 (hexagonal) requires γ = 120°',
    ]);
    expect(check(row({ spg: 'P2', cell: '50,55,,,,' }))).toHaveLength(4); // 4 missing params
    expect(check(row({ spg: 'P21/c' }))[0]).toMatch(/SPG: error: .*not a space group/);
  });

  it('checks numeric fields and cross-field rules', () => {
    expect(check(row({ osc: '400' }))).toEqual(['oscillation range: error: Oscillation range (400°) exceeds total rotation (360°)']);
    expect(check(row({ total: 'abc' }))).toEqual(['total rot. angle: error: "abc" is not a number']);
    expect(validateField('transmission', '120')?.message).toBe('Must be ≤ 100 %');
    expect(validateField('energy', '40')?.severity).toBe('warning');
    expect(validateField('comments', 'anything goes')).toBeNull();
  });
});
