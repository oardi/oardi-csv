# Done

## Import behavior

- [x] **Apply import defaults consistently when options are `undefined`.** Completed on 2026-12-04. Omitted and explicitly undefined options use `header: true` and `skipEmptyLines: 'greedy'`. Required-column checks use the parsed headers, and explicit `false` overrides remain supported. Regression tests and the browser demo cover the defaults. (`src/csv.ts`, `tests/csv.test.ts`, `demo/`)

- [x] **Skip empty records before processing headers.** With the default `skipEmptyLines: 'greedy'`, importing `,,\nid,name,age\n1,Ada,36` with `delimiter: ','` treats the first record as the header. With `rejectDuplicateHeaders: true`, it reports `DuplicateHeader` for the empty name and discards all rows. Cover delimiter-only and quoted-empty records before a valid header in both string and `File` imports. Preserve the configured empty-line behavior. (`src/csv.ts`, `tests/csv.test.ts`)

    Completed on 2026-12-02. Empty leading records are skipped before Papa Parse processes headers. Regression tests cover string and `File` inputs, configured empty-line behavior, custom delimiters, and quote error positions.

## Browser examples

- [x] **Add a small static demo for the `Csv` helper.** The demo uses HTML, plain JavaScript and CSS custom properties with the existing package dependencies. The README documents the local start and static build.
    - Convert editable CSV samples to formatted JSON with `Csv.parse()` and `JSON.stringify()`, and JSON to CSV with `JSON.parse()` and `Csv.unparse()`. Both directions include copyable code and a result panel.
    - Select local CSV or JSON files for processing in the browser. The demo passes CSV files directly to `Csv.parse()` and reads JSON files as text before parsing.
    - Show CSV diagnostics, invalid JSON and file read errors next to the relevant input. Both directions were verified in Chrome with edited text and local files.

    Completed on 2026-12-03. (`demo/`, `readme.md`)

## Documentation and validation

- [x] **Document single-column imports.** The README explains that auto-detection can report `UndetectableDelimiter` and that an explicit delimiter resolves this for single-column CSV. Completed on 2026-12-03. (`readme.md`)

## Git history

### 2026-11-28 · `bf421f2`

- [x] **Document implementation conventions.** Added guidance to `AGENTS.md` on reusing project patterns, keeping implementations focused, and reserving comments for non-obvious information.

### 2026-11-23 · `v0.3.0` (`7c21edd`)

- [x] **Report multiple validation issues per row.** Added `CsvValidationIssue` with optional column identifiers and support for readonly issue lists. Kept string validators compatible and allowed empty lists to accept a row. Added runtime, ESM/CommonJS type, and packed-consumer coverage.

### 2026-11-22 · `v0.2.0` (`9cd4017`)

- [x] **Reject duplicate headers on request.** Added `rejectDuplicateHeaders` to detect names that collide after `transformHeader`. Schema errors prevent row mapping and validation. Tests covered leading blank or whitespace-only lines and the default automatic renaming behavior.
- [x] **Document CSV export formatting.** Added examples for selecting and ordering columns, choosing a delimiter, quoting values, and escaping spreadsheet formulas with `escapeFormulae`.

### 2026-11-20 · `v0.1.0` (`e707653`)

- [x] **Extract CSV support into `@oardi/csv`.** Moved the API out of `@oardi/ts-utils` and renamed `CsvHelper` to `Csv`. Carried over `CsvParseError`, the import types, and support for required columns, row mapping, validation, and error modes. Documented consumer migration.
- [x] **Reject failed browser `File` imports.** Guarded parser callbacks so an exception inside `FileReader` rejects the import Promise with the original error.
- [x] **Set up private GitHub distribution.** Added direct dependencies on Papa Parse, its TypeScript declarations, and `@oardi/ts-types`. Configured `prepare` to build JavaScript and declarations. The ESM entry forwards to CommonJS so both formats share class identity. Documented installation by tag or commit hash.
- [x] **Add package validation and CI.** Added Node and jsdom behavior tests, ESM/CommonJS type checks, a packed-consumer smoke test, formatting checks, and a CI workflow running `npm ci` and `npm run validate`.
