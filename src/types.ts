export interface SampleRow {
  /** Stable id assigned on load; not part of the CSV. */
  id: string;
  /** One string per entry in Dataset.columns. */
  values: string[];
}

export interface Dataset {
  fileName: string;
  /** Leading comment lines (incl. the "#parcel name, ..." header), kept verbatim for export. */
  headerLines: string[];
  columns: string[];
  rows: SampleRow[];
  newline: string;
}

export type GroupFieldId = 'parcel' | 'container' | 'protein' | 'sample';

export const GROUP_FIELDS: { id: GroupFieldId; label: string; column: string }[] = [
  { id: 'parcel', label: 'Parcel', column: 'parcel name' },
  { id: 'container', label: 'Container', column: 'container name' },
  { id: 'protein', label: 'Protein', column: 'protein acronym' },
  { id: 'sample', label: 'Sample', column: 'sample acronym' },
];

export const norm = (s: string) => s.toLowerCase().replace(/[\s_.-]+/g, '');

export function findColumn(columns: string[], name: string): number {
  const n = norm(name);
  return columns.findIndex((c) => norm(c) === n);
}
