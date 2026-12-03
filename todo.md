# TODO

## Findings

### Import behavior

- [ ] **Apply import defaults consistently when options are `undefined`.** Passing `header: undefined` overrides the wrapper's `header: true` and returns array rows. With `requiredColumns: ['id']`, it instead reports `MissingColumn` for a present header. Verify omitted and explicitly undefined `header` and `skipEmptyLines` options, alongside explicit `false` overrides. (`src/csv.ts`, `src/csv.types.ts`)
- [ ] **Apply `transformHeader` consistently.** With `header => 'col_' + header`, importing `id,name\n1,Ada` produces `col_col_id` and `col_col_name`, so `requiredColumns: ['col_id']` fails. Define how a single transformation applies to result keys, required-column checks and duplicate detection. Update the existing test that expects the double prefix and document the compatibility impact. (`src/csv.ts`, `tests/csv.test.ts`)
- [ ] **Reject unsupported parser modes at runtime.** The options spread forwards callbacks supplied by JavaScript or through a wider typed object. A `step` callback can receive the records while `Csv.parse()` resolves with empty `data`, `errors` and `meta`. Validate the unsupported `step`, `chunk`, `worker` and `download` options at the public entry point and verify that the Promise settles with a clear error. (`src/csv.ts`, `src/csv.types.ts`)
- [ ] **Define whether `preview` counts skipped records.** With `delimiter: ','` and `preview: 2`, `id,name\n\n1,Ada\n2,Grace` returns only Ada because Papa Parse applies its preview limit before discarding blank records. Document the counting rule or align it with the logical records used for row callbacks. Cover string and `File` inputs. (`src/csv.types.ts`, `readme.md`)

### Documentation and validation

- [ ] **Document single-column imports and update the install example.** Explain that auto-detection can report `UndetectableDelimiter` for valid one-column CSV and that an explicit delimiter allows strict imports to succeed. Update the GitHub install example, which still pins `v0.1.0`, to the current release tag after confirming it is available on GitHub. (`readme.md`)
- [ ] **Make the `File` test reflect what it exercises.** The test named `retains duplicate-header detection across browser File chunks` changes `Papa.LocalChunkSize`, but Papa Parse disables chunking without `step` or `chunk` and reads the whole file. Rename or consolidate the case. Verify actual chunk boundaries if a streaming API is added. (`tests/csv.test.ts`)
- [ ] **Exercise the Git install lifecycle.** The package smoke test installs a prebuilt archive with `--ignore-scripts`. Add a consumer check against a local Git fixture pinned to a commit and containing source files without `dist/`. Verify that `prepare` builds the package and that the installed ESM, CommonJS and declaration entry points resolve. (`scripts/package-smoke-test.mjs`, `package.json`)

## Browser examples

- [ ] **Add a small static demo for the `Csv` helper.** Use HTML, plain JavaScript and CSS custom properties with the existing package dependencies. Document how to run it locally from the README.
    - Provide editable sample input and copyable, formatted code examples for both directions. Use `Csv.parse()` and `JSON.stringify()` for CSV → JSON, and `JSON.parse()` and `Csv.unparse()` for JSON → CSV. Show the formatted JSON or CSV output alongside the example.
    - Let users select local CSV or JSON files with a file input. Pass CSV files directly to `Csv.parse()` and read JSON files as text before parsing. Process both entirely in the browser.
    - Display CSV import diagnostics, invalid JSON, and file read errors next to the relevant input. Verify both conversion directions with pasted text and local files.

## Possible extensions

- [ ] **Skip parser-invalid records on request.** Add an import option so records with reliably attributable errors such as `TooFewFields` or `TooManyFields` never reach `mapRow`, `validateRow` or `data`. Preserve parser diagnostics and define how to handle quote and document-wide errors without a reliable data row index.
- [ ] **Validate uniqueness across records.** Let callers check a mapped value or composite key and report both the first occurrence and the conflicting record. Define whether rejected records participate and which rows stay in `data` when errors are collected.
- [ ] **Support an exact header schema.** Offer an opt-in check for unexpected columns alongside `requiredColumns`. Consider an independent check for blank header names, and use the transformed names in diagnostics.
- [ ] **Export with explicit header labels.** Allow callers to select and order object keys while supplying separate labels for the CSV header. Adapt the selection to Papa Parse's `{ fields, data }` input and preserve its quoting and formula-escaping options.
- [ ] **Add a bounded import preview.** Return headers, a sample of logical records and an indication of whether more records are available. Define whether mapping and validation run on the sample and distinguish a successful preview from a validated full import. Settle the existing `preview` counting behavior first.
- [ ] **Explore cancellable streaming for large files.** Use a separate API that yields records or batches without accumulating the whole result. Define schema checking, row indexes, cancellation and decoding across chunk boundaries before exposing it.
