/**
 * The 65 Sohncke space groups (the only ones possible for chiral molecules such as proteins),
 * by crystal system, and the unit-cell constraints each system implies.
 */
export type CrystalSystem =
  | 'triclinic'
  | 'monoclinic'
  | 'orthorhombic'
  | 'tetragonal'
  | 'trigonal'
  | 'rhombohedral' // R3 / R32: hexagonal or rhombohedral setting
  | 'hexagonal'
  | 'cubic';

const GROUPS: Record<CrystalSystem, string[]> = {
  triclinic: ['P1'],
  monoclinic: ['P2', 'P21', 'C2'],
  orthorhombic: ['P222', 'P2221', 'P21212', 'P212121', 'C2221', 'C222', 'F222', 'I222', 'I212121'],
  tetragonal: [
    'P4', 'P41', 'P42', 'P43', 'I4', 'I41', 'P422', 'P4212', 'P4122', 'P41212', 'P4222', 'P42212',
    'P4322', 'P43212', 'I422', 'I4122',
  ],
  trigonal: ['P3', 'P31', 'P32', 'P312', 'P321', 'P3112', 'P3121', 'P3212', 'P3221'],
  rhombohedral: ['R3', 'R32'],
  hexagonal: ['P6', 'P61', 'P65', 'P62', 'P64', 'P63', 'P622', 'P6122', 'P6522', 'P6222', 'P6422', 'P6322'],
  cubic: [
    'P23', 'F23', 'I23', 'P213', 'I213', 'P432', 'P4232', 'F432', 'F4132', 'I432', 'P4332', 'P4132', 'I4132',
  ],
};

/** Common alternative spellings / settings. */
const ALIASES: Record<string, string> = {
  P121: 'P2', P1211: 'P21', C121: 'C2', I121: 'C2', I2: 'C2', // monoclinic full symbols / I2 setting
  H3: 'P3', H32: 'P321', // hexagonal setting of R3 / R32: same cell constraints as trigonal P
};

const SYSTEM_OF = new Map<string, CrystalSystem>();
for (const [system, symbols] of Object.entries(GROUPS) as [CrystalSystem, string[]][]) {
  for (const s of symbols) SYSTEM_OF.set(s, system);
}

const normalize = (symbol: string) => symbol.replace(/[\s_()]/g, '').toUpperCase();

/** Crystal system of a space-group symbol such as "P 21 21 21" or "P212121"; null if not recognised. */
export function crystalSystem(symbol: string): CrystalSystem | null {
  const s = normalize(symbol);
  if (s === 'H3' || s === 'H32') return 'trigonal';
  return SYSTEM_OF.get(ALIASES[s] ?? s) ?? null;
}

export type CellKey = 'a' | 'b' | 'c' | 'alpha' | 'beta' | 'gamma';
export type Cell = Record<CellKey, number>;
export interface CellViolation {
  key: CellKey;
  message: string;
}

export const CELL_TOLERANCE = { lengthRelative: 0.005, angleDegrees: 0.5 };

const lenEq = (x: number, y: number) => Math.abs(x - y) <= CELL_TOLERANCE.lengthRelative * Math.max(x, y);
const angEq = (x: number, target: number) => Math.abs(x - target) <= CELL_TOLERANCE.angleDegrees;
const SYMBOL: Record<CellKey, string> = { a: 'a', b: 'b', c: 'c', alpha: 'α', beta: 'β', gamma: 'γ' };

function check(cell: Cell, lengths: CellKey[][], angles: [CellKey, number][]): CellViolation[] {
  const out: CellViolation[] = [];
  for (const [first, ...rest] of lengths) {
    for (const k of rest) {
      if (!lenEq(cell[first], cell[k])) out.push({ key: k, message: `requires ${SYMBOL[first]} = ${SYMBOL[k]}` });
    }
  }
  for (const [k, target] of angles) {
    if (!angEq(cell[k], target)) out.push({ key: k, message: `requires ${SYMBOL[k]} = ${target}°` });
  }
  return out;
}

const HEX = (cell: Cell) => check(cell, [['a', 'b']], [['alpha', 90], ['beta', 90], ['gamma', 120]]);

/** Ways in which the cell violates the metric constraints of the crystal system (empty if consistent). */
export function cellViolations(system: CrystalSystem, cell: Cell): CellViolation[] {
  switch (system) {
    case 'triclinic':
      return [];
    case 'monoclinic':
      return check(cell, [], [['alpha', 90], ['gamma', 90]]);
    case 'orthorhombic':
      return check(cell, [], [['alpha', 90], ['beta', 90], ['gamma', 90]]);
    case 'tetragonal':
      return check(cell, [['a', 'b']], [['alpha', 90], ['beta', 90], ['gamma', 90]]);
    case 'trigonal':
    case 'hexagonal':
      return HEX(cell);
    case 'rhombohedral': {
      const hex = HEX(cell);
      if (!hex.length) return [];
      const rhombo = check(cell, [['a', 'b', 'c']], []);
      if (!rhombo.length && angEq(cell.beta, cell.alpha) && angEq(cell.gamma, cell.alpha)) return [];
      return hex.map((v) => ({ ...v, message: `${v.message} (hexagonal setting; or a = b = c, α = β = γ)` }));
    }
    case 'cubic':
      return check(cell, [['a', 'b', 'c']], [['alpha', 90], ['beta', 90], ['gamma', 90]]);
  }
}
