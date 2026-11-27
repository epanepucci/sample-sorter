# Sample Sorter

A browser app for reviewing and editing **sample information lists** for macromolecular
crystallography shipments: the CSV files used to describe parcels, containers (pucks) and
samples when shipping to the BioMAX beamline at MAX IV via EXI.

Writing these files by hand or in a spreadsheet makes it easy to get wrong: a duplicated
sample name, a position that doesn't exist in the puck, a unit cell that contradicts the
space group. Sample Sorter loads the CSV, shows it grouped the way a shipment is organised,
lets you edit many samples at once, checks the data as you go, and writes the file back
out in the same format.

Everything runs locally in the browser: files are never uploaded anywhere.

## Features

- **Load a CSV** by dropping it anywhere on the window, with the *Upload CSV* button, or
  try the bundled example with *Load example*.
- **Group** rows by parcel, container, protein acronym and/or sample acronym. The order
  in which you switch groupings on sets the nesting (e.g. Parcel → Container). Groups can
  be collapsed and show sample, selection and issue counts.
- **Select** samples by clicking, shift-clicking a range, dragging over rows (with
  auto-scroll), or with a group's checkbox to take the whole group.
- **Edit all selected rows at once** in the side panel. Fields where the selection
  differs show as *(mixed)*; only fields you change are written. Suggestions come from
  values already used in the file. Double-click a cell to edit a single value.
- **Undo / redo** (Ctrl+Z / Ctrl+Shift+Z) for every edit.
- **Filter** by text, show *Issues only*, and hide columns that are empty in every row.
- **Validate** the data continuously (see below), with cell markers, per-group counts and
  a clickable issue list that jumps to the problem row.
- **Download CSV** writes the data back in the original format. Comment lines, header and
  line endings are preserved, so an unedited file round-trips byte for byte.

## File format

The expected format is the MAX IV / EXI sample information list, as in
[`example_sampleInfoList_diffplan.csv`](example_sampleInfoList_diffplan.csv):

```
# Please see https://www.maxiv.lu.se/…
#parcel name, container name, container type, container position, protein acronym, sample acronym, pin barcode, SPG, cellA, …
Dewar1,MX-001,Unipuck,1,bo,SampleA01,,,,,,,,,Default,1.5,,50,,,,,,,360,,,,17,100,0.002,0.1
```

Leading `#` lines are kept as-is; the one listing `parcel name` gives the column names.
Columns are matched by name, so order and missing columns are tolerated. A file with no
header is read using the standard column order.

## Validation

Problems are reported as **errors** (likely to be rejected or clearly inconsistent) or
**warnings** (allowed but suspicious). Validation never blocks editing; downloading with
errors asks for confirmation.

- **Required:** parcel name, container name, container type, container position, protein
  acronym, sample acronym.
- **Names:** letters, digits, `-` and `_` only, at most 45 characters.
- **Containers:** type is Unipuck (positions 1–16) or Spinepuck (1–10); a position is used
  by at most one sample; a container stays in one parcel and has one type.
- **Samples:** sample acronyms are unique across the whole file.
- **Numbers:** numeric fields must parse and lie in a valid range (e.g. transmission
  0–100 %, positive exposure time). Unusual values give a warning (resolution outside
  0.5–10 Å, energy outside 5–25 keV, rotation over 360°). Oscillation range may not exceed
  the total rotation; a required resolution better than the aimed one is a warning.
- **Space group and unit cell:** SPG / forced SPG must be one of the 65 space groups
  possible for protein crystals (common spellings like `P 21 21 21`, `P1211`, `H3` are
  accepted). The cell must have all six parameters or none, and a complete cell must
  satisfy the constraints of the crystal system (e.g. tetragonal a = b and all angles 90°;
  hexagonal a = b, γ = 120°; cubic a = b = c), within 0.5 % on lengths and 0.5° on angles.

The limits and allowed values are best-effort defaults and live in `CONFIG` at the top of
[`src/validation.ts`](src/validation.ts).

## Development

Requires Node.js 18 or newer.

```sh
npm install
npm run dev      # start the dev server
npm test         # run unit tests (Vitest)
npm run build    # type-check and build into dist/
```

Built with React, TypeScript, Vite and PapaParse; table contents use the Fira Code font.

| Path | Contents |
| --- | --- |
| `src/csv.ts` | CSV parsing and serialisation |
| `src/state.ts` | Edit reducer with undo/redo |
| `src/grouping.ts` | Nested grouping of rows |
| `src/validation.ts` | Validation rules and configuration |
| `src/spaceGroups.ts` | Space groups and unit-cell constraints |
| `src/components/` | Table, edit panel, group bar, issue list |
| `src/App.tsx` | App shell: loading, drag-and-drop, toolbar, filters |
