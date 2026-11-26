import { cellViolations, crystalSystem, type Cell, type CellKey } from './spaceGroups';
import { findColumn, norm, type Dataset, type SampleRow } from './types';

export type Severity = 'error' | 'warning';
export interface Finding {
  severity: Severity;
  message: string;
}
export interface Issue extends Finding {
  rowId: string;
  column: number;
}
export interface ValidationResult {
  issues: Issue[];
  byCell: Map<string, Issue[]>; // `${rowId}:${column}`
  byRow: Map<string, Issue[]>;
  errorCount: number;
  warningCount: number;
}

/** Tunable limits. Defaults are best guesses for the MAX IV / EXI import; adjust here. */
export const CONFIG = {
  maxNameLength: 45,
  namePattern: /^[A-Za-z0-9_-]+$/,
  containerCapacity: { unipuck: 16, spinepuck: 10 } as Record<string, number>,
  experimentTypes: [
    'Default', 'MXPressE', 'MXPressE_SAD', 'MXPressF', 'MXPressO', 'MXPressP', 'MXPressP_SAD',
    'MXPressI', 'MXPressA', 'MXScore', 'SAD', 'OSC',
  ],
  resolutionA: [0.5, 10] as [number, number],
  energyKeV: [5, 25] as [number, number],
  maxRotationDeg: 360,
};

export const cellKey = (rowId: string, column: number) => `${rowId}:${column}`;

// ---- single-field rules -------------------------------------------------------------------

type FieldRule = (v: string) => Finding | null;
const error = (message: string): Finding => ({ severity: 'error', message });
const warning = (message: string): Finding => ({ severity: 'warning', message });

const required =
  (rule: FieldRule): FieldRule =>
  (v) => (v === '' ? error('Required') : rule(v));

const name: FieldRule = (v) => {
  if (v === '') return null;
  if (v.length > CONFIG.maxNameLength) return error(`Longer than ${CONFIG.maxNameLength} characters`);
  if (!CONFIG.namePattern.test(v)) return error('Only letters, digits, "-" and "_" are allowed (no spaces)');
  return null;
};

interface NumOpts {
  min?: number;
  minExclusive?: boolean;
  max?: number;
  integer?: boolean;
  usual?: [number, number];
  unit?: string;
}
const num =
  ({ min, minExclusive, max, integer, usual, unit = '' }: NumOpts): FieldRule =>
  (v) => {
    if (v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return error(`"${v}" is not a number`);
    if (integer && !Number.isInteger(n)) return error('Must be a whole number');
    if (min !== undefined && (minExclusive ? n <= min : n < min))
      return error(`Must be ${minExclusive ? '>' : '≥'} ${min}${unit}`);
    if (max !== undefined && n > max) return error(`Must be ≤ ${max}${unit}`);
    if (usual && (n < usual[0] || n > usual[1])) return warning(`Unusual value; expected ${usual[0]}–${usual[1]}${unit}`);
    return null;
  };

const positive = (unit = '', usual?: [number, number]) => num({ min: 0, minExclusive: true, unit, usual });
const percent = num({ min: 0, max: 100, unit: ' %' });

const spaceGroup: FieldRule = (v) =>
  v === '' || crystalSystem(v) ? null : error(`"${v}" is not a space group possible for protein crystals`);

const containerType: FieldRule = (v) =>
  norm(v) in CONFIG.containerCapacity
    ? null
    : error(`Unknown container type; expected ${Object.keys(CONFIG.containerCapacity).map(cap).join(' or ')}`);

const experimentType: FieldRule = (v) =>
  v === '' || CONFIG.experimentTypes.some((t) => norm(t) === norm(v))
    ? null
    : warning(`Unknown experiment type; known: ${CONFIG.experimentTypes.join(', ')}`);

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const FIELD_RULES: Record<string, FieldRule> = {
  'parcel name': required(name),
  'container name': required(name),
  'container type': required(containerType),
  'container position': required(num({ min: 1, integer: true })),
  'protein acronym': required(name),
  'sample acronym': required(name),
  SPG: spaceGroup,
  'forced SPG': spaceGroup,
  cellA: positive(' Å'),
  cellB: positive(' Å'),
  cellC: positive(' Å'),
  cellAlpha: num({ min: 0, minExclusive: true, max: 180, unit: '°' }),
  cellBeta: num({ min: 0, minExclusive: true, max: 180, unit: '°' }),
  cellGamma: num({ min: 0, minExclusive: true, max: 180, unit: '°' }),
  experimentType,
  'aimed Resolution': positive(' Å', CONFIG.resolutionA),
  'required Resolution': positive(' Å', CONFIG.resolutionA),
  'beam diameter': positive(' µm'),
  'number of positions': num({ min: 1, integer: true }),
  'aimed multiplicity': positive(),
  'aimed completeness': percent,
  'radiation sensitivity': num({ min: 0 }),
  'total rot. angle': num({ min: 0, minExclusive: true, usual: [0, CONFIG.maxRotationDeg], unit: '°' }),
  'min osc. angle': positive('°'),
  'observed resolution': positive(' Å'),
  energy: positive(' keV', CONFIG.energyKeV),
  transmission: percent,
  'exposure time': positive(' s'),
  'oscillation range': positive('°'),
};
const RULES_BY_NORM = new Map(Object.entries(FIELD_RULES).map(([k, r]) => [norm(k), r]));

/** Check one value in isolation (used for live feedback while editing). */
export function validateField(columnName: string, value: string): Finding | null {
  return RULES_BY_NORM.get(norm(columnName))?.(value.trim()) ?? null;
}

// ---- whole-dataset validation ---------------------------------------------------------------

export function validate(ds: Dataset): ValidationResult {
  const issues: Issue[] = [];
  const col = (name: string) => findColumn(ds.columns, name);
  const add = (row: SampleRow, column: number, f: Finding) => column >= 0 && issues.push({ ...f, rowId: row.id, column });
  const val = (row: SampleRow, column: number) => (column >= 0 ? row.values[column] : '');
  const numVal = (row: SampleRow, column: number) => {
    const v = val(row, column);
    return v === '' ? NaN : Number(v);
  };

  const C = {
    parcel: col('parcel name'),
    container: col('container name'),
    type: col('container type'),
    position: col('container position'),
    sample: col('sample acronym'),
    spg: col('SPG'),
    forcedSpg: col('forced SPG'),
    aimedRes: col('aimed Resolution'),
    reqRes: col('required Resolution'),
    totalRot: col('total rot. angle'),
    osc: col('oscillation range'),
  };
  const cellCols: Record<CellKey, number> = {
    a: col('cellA'), b: col('cellB'), c: col('cellC'),
    alpha: col('cellAlpha'), beta: col('cellBeta'), gamma: col('cellGamma'),
  };

  // Single-field rules.
  const ruleCols = ds.columns.map((c) => RULES_BY_NORM.get(norm(c)));
  for (const row of ds.rows) {
    ruleCols.forEach((rule, c) => {
      const f = rule?.(row.values[c]);
      if (f) add(row, c, f);
    });
  }

  // Row-level rules.
  for (const row of ds.rows) {
    const capacity = CONFIG.containerCapacity[norm(val(row, C.type))];
    const pos = numVal(row, C.position);
    if (capacity && Number.isInteger(pos) && pos > capacity)
      add(row, C.position, error(`${val(row, C.type)} has positions 1–${capacity}`));

    const aimed = numVal(row, C.aimedRes);
    const req = numVal(row, C.reqRes);
    if (aimed > 0 && req > 0 && req < aimed)
      add(row, C.reqRes, warning(`Required resolution (${req} Å) is better than aimed (${aimed} Å)`));

    const total = numVal(row, C.totalRot);
    const osc = numVal(row, C.osc);
    if (total > 0 && osc > 0 && osc > total)
      add(row, C.osc, error(`Oscillation range (${osc}°) exceeds total rotation (${total}°)`));

    // Unit cell: all six or none; if complete, it must fit the crystal system of the space group.
    const keys = Object.keys(cellCols) as CellKey[];
    const present = keys.filter((k) => val(row, cellCols[k]) !== '');
    if (present.length > 0 && present.length < 6) {
      for (const k of keys) {
        if (!present.includes(k)) add(row, cellCols[k], warning('Incomplete unit cell: give all six parameters or none'));
      }
    } else if (present.length === 6) {
      const cell = Object.fromEntries(keys.map((k) => [k, numVal(row, cellCols[k])])) as Cell;
      const cellValid = keys.every((k) => cell[k] > 0) && cell.alpha < 180 && cell.beta < 180 && cell.gamma < 180;
      const sgCol = val(row, C.spg) ? C.spg : C.forcedSpg;
      const sg = val(row, sgCol);
      const system = sg ? crystalSystem(sg) : null;
      if (cellValid && system) {
        for (const v of cellViolations(system, cell)) {
          add(row, cellCols[v.key], error(`${sg} (${system}) ${v.message}`));
        }
      }
    }
  }

  // File-level uniqueness / consistency.
  const groupBy = (key: (r: SampleRow) => string | null) => {
    const m = new Map<string, SampleRow[]>();
    for (const r of ds.rows) {
      const k = key(r);
      if (k === null) continue;
      const list = m.get(k);
      list ? list.push(r) : m.set(k, [r]);
    }
    return m;
  };

  for (const [sample, rows] of groupBy((r) => val(r, C.sample) || null)) {
    if (rows.length > 1) for (const r of rows) add(r, C.sample, error(`Sample acronym "${sample}" is used ${rows.length} times`));
  }

  for (const [, rows] of groupBy((r) =>
    val(r, C.container) && val(r, C.position) ? `${val(r, C.container)}\u0000${val(r, C.position)}` : null,
  )) {
    if (rows.length > 1) {
      const msg = `Position ${val(rows[0], C.position)} in ${val(rows[0], C.container)} is used by ${rows.length} samples`;
      for (const r of rows) add(r, C.position, error(msg));
    }
  }

  for (const [container, rows] of groupBy((r) => val(r, C.container) || null)) {
    const parcels = [...new Set(rows.map((r) => val(r, C.parcel)))];
    if (parcels.length > 1)
      for (const r of rows) add(r, C.container, error(`Container "${container}" is split across parcels ${parcels.join(', ')}`));
    const types = [...new Set(rows.map((r) => val(r, C.type)))];
    if (types.length > 1)
      for (const r of rows) add(r, C.type, error(`Container "${container}" has mixed types: ${types.join(', ')}`));
  }

  // Index, in table order.
  const rowIndex = new Map(ds.rows.map((r, i) => [r.id, i]));
  issues.sort((x, y) => rowIndex.get(x.rowId)! - rowIndex.get(y.rowId)! || x.column - y.column);
  const byCell = new Map<string, Issue[]>();
  const byRow = new Map<string, Issue[]>();
  let errorCount = 0;
  for (const i of issues) {
    const k = cellKey(i.rowId, i.column);
    byCell.get(k)?.push(i) ?? byCell.set(k, [i]);
    byRow.get(i.rowId)?.push(i) ?? byRow.set(i.rowId, [i]);
    if (i.severity === 'error') errorCount++;
  }
  return { issues, byCell, byRow, errorCount, warningCount: issues.length - errorCount };
}

