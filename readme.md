# @oardi/csv

Parse and export CSV with Papa Parse in Node.js and the browser.
Use `Csv.parse()` to apply your import rules in one call.

- Require specific columns and reject duplicate headers.
- Map rows to your application's data shape and validate them before use.
- Collect parser and import errors together or throw a `CsvParseError`.

[Try the browser demo](https://oardi.github.io/oardi-csv/) to convert CSV and JSON.
Files you select are processed in your browser.

## Install

```sh
npm install @oardi/csv@github:oardi/oardi-csv#v0.3.0
```

Pin to a published GitHub tag or replace the tag with a full commit SHA. Allow
install scripts so `prepare` can build the package. Dependencies are installed
automatically. ESM, CommonJS, and TypeScript are supported.

## Import CSV

```ts
import { Csv } from '@oardi/csv';

const { data, errors } = await Csv.parse('id,name\n001,Ada');
```

`Csv.parse()` takes a string or browser `File` and resolves to `{ data, errors, meta }`.
By default, the first nonblank record supplies the headers, blank records are
skipped, and values stay strings. Omit `header` and `skipEmptyLines` or pass
`undefined` to use their defaults of `true` and `'greedy'`. Set either option
to `false` to disable its behavior. Type arguments describe the result shape.
Use row validation to check values at runtime.

```ts
const result = await Csv.parse('name,age\nAda,36\nGrace,invalid', {
	requiredColumns: ['name', 'age'],
	rejectDuplicateHeaders: true,
	mapRow: row => ({ name: row['name'] ?? '', age: Number(row['age']) }),
	validateRow: ({ age }) =>
		Number.isInteger(age) && age >= 0
			? []
			: [{ column: 'age', message: 'Enter a non-negative integer.' }],
});
// result.data contains Ada. result.errors contains Grace's validation error.
```

- **Headers.** `requiredColumns` and `rejectDuplicateHeaders` check transformed
  names in header mode. Missing required columns or detected duplicate names stop row
  processing. Additional columns are allowed. Papa Parse renames duplicates by
  default.
- **Rows.** `mapRow` runs before `validateRow`. Both callbacks receive a zero-based
  data record index after skipping the header and empty records. To accept a row,
  return `undefined` or an empty issue list from `validateRow`. Return a message
  or a list of `CsvValidationIssue` objects to reject it. Callback exceptions also
  reject the row. Each issue has a `message` and an optional `column`.
- **Errors.** The default `errorMode: 'collect'` returns errors alongside data,
  which can include rows flagged by Papa Parse. With `errorMode: 'throw'`, any
  reported error rejects with a `CsvParseError` that holds the full `result`.
  File I/O failures and exceptions from parser callbacks such as `transform`
  reject in either mode.
- **Parser options.** Set options such as `delimiter`, `transformHeader`,
  `dynamicTyping`, or `encoding` for files. Set an explicit delimiter for
  single-column CSV when auto-detection reports `UndetectableDelimiter`.
  Streaming, workers, and downloads are outside this API.

Use a second type argument when raw rows have a different shape, for example
`Csv.parse<string[], string[]>(text, { header: false })`. In CommonJS, use
`const { Csv, CsvParseError } = require('@oardi/csv')`.

## Export CSV

```ts
const csv = Csv.unparse([{ name: 'Ada, Lovelace', id: '001' }], {
	columns: ['id', 'name'],
	escapeFormulae: true,
});
```

`Csv.unparse()` forwards Papa Parse options such as column order, delimiters, and
quoting. Enable `escapeFormulae` to prefix formula-like text with an apostrophe
when exporting to spreadsheets.

## Migrate from @oardi/ts-utils

Replace `CsvHelper` from `@oardi/ts-utils` or its `helpers/csv` subpath with
`Csv` from `@oardi/csv`. Import `CsvParseError` and the CSV types from
`@oardi/csv` too.

## Develop and release

Use Node.js 24. Run `npm ci` and `npm run validate` locally. CI runs the same
checks, including types, runtime tests, the packed package, and formatting.

Start the demo with `npm run demo`. The static build from `npm run demo:build`
goes to `demo/dist/`. The build disables Vite's minification to avoid a runtime
error in the bundled Papa Parse code. CI deploys it to GitHub Pages after
validation on `main`.

Align `package.json`, both root version fields in `package-lock.json`, and the dated
[changelog](changelog.md) entry before tagging the matching commit as `v<version>`.
Releases are distributed via GitHub tags.

[MIT](LICENSE)
