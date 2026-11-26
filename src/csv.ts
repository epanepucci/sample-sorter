import Papa from 'papaparse';
import type { Dataset, SampleRow } from './types';

/** Column layout of the MAX IV / EXI sample information list. Used when a file has no header. */
export const DEFAULT_COLUMNS = [
  'parcel name', 'container name', 'container type', 'container position', 'protein acronym',
  'sample acronym', 'pin barcode', 'SPG', 'cellA', 'cellB', 'cellC', 'cellAlpha', 'cellBeta',
  'cellGamma', 'experimentType', 'aimed Resolution', 'required Resolution', 'beam diameter',
  'number of positions', 'aimed multiplicity', 'aimed completeness', 'forced SPG',
  'radiation sensitivity', 'smiles', 'total rot. angle', 'min osc. angle', 'observed resolution',
  'comments', 'energy', 'transmission', 'exposure time', 'oscillation range',
];

function parseLine(line: string): string[] {
  const r = Papa.parse<string[]>(line, { delimiter: ',' });
  return (r.data[0] ?? []).map((s) => s.trim());
}

const isComment = (line: string) => line.trimStart().startsWith('#');
const looksLikeHeader = (line: string) => /parcel\s*name/i.test(line);

let nextId = 0;

export function parseSampleCsv(text: string, fileName = 'samples.csv'): Dataset {
  text = text.replace(/^﻿/, '');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);

  // Leading comment block; the column header is the comment line naming "parcel name" (else the last one).
  const headerLines: string[] = [];
  let i = 0;
  while (i < lines.length && isComment(lines[i])) headerLines.push(lines[i++]);

  let columns: string[];
  if (headerLines.length) {
    const h = [...headerLines].reverse().find(looksLikeHeader) ?? headerLines[headerLines.length - 1];
    columns = parseLine(h.trimStart().slice(1));
  } else if (i < lines.length && looksLikeHeader(lines[i])) {
    headerLines.push(lines[i]);
    columns = parseLine(lines[i++]);
  } else {
    columns = [...DEFAULT_COLUMNS];
    headerLines.push('#' + DEFAULT_COLUMNS.join(', '));
  }
  while (columns.length && columns[columns.length - 1] === '') columns.pop();

  const parsed = Papa.parse<string[]>(lines.slice(i).join('\n'), {
    delimiter: ',',
    skipEmptyLines: 'greedy',
  });

  // Extend columns if some row carries data beyond the header.
  for (const cells of parsed.data) {
    let last = cells.length - 1;
    while (last >= 0 && cells[last].trim() === '') last--;
    while (columns.length <= last) columns.push(`column ${columns.length + 1}`);
  }

  const rows: SampleRow[] = parsed.data.map((cells) => ({
    id: `r${nextId++}`,
    values: columns.map((_, c) => (cells[c] ?? '').trim()),
  }));

  return { fileName, headerLines, columns, rows, newline };
}

export function serializeSampleCsv(ds: Dataset): string {
  const lines = [...ds.headerLines];
  if (ds.rows.length) {
    lines.push(Papa.unparse(ds.rows.map((r) => r.values), { newline: ds.newline }));
  }
  return lines.join(ds.newline) + ds.newline;
}
