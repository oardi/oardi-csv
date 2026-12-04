# Changelog

## [Unreleased]

## [0.5.0] - 2026-12-04

- fixed CSV imports to use the default settings when `header` or `skipEmptyLines` is explicitly `undefined`
- fixed a Papa Parse runtime error in the browser demo by disabling Vite minification

## [0.4.0] - 2026-12-03

- fixed CSV string and browser `File` imports treating leading empty records as headers, including delimiter-only and quoted-empty records under `skipEmptyLines: 'greedy'`

## [0.3.0] - 2026-11-23

- added multiple row-validation issues with optional column identifiers, preserving string validators and accepting empty or readonly issue lists

## [0.2.0] - 2026-11-22

- added optional duplicate-header rejection after header transformation, including after leading blank or whitespace-only rows, with schema errors and skipped row processing
- documented duplicate-header checks and export examples for column selection, delimiters, quoting, and formula escaping

## [0.1.0] - 2026-11-20

- fixed browser File imports remaining pending when a parser callback throws
- extracted the CSV import and export API from `@oardi/ts-utils`, renaming `CsvHelper` to `Csv`
- preserved required-column checks, row mapping and validation, error modes, parser options, and browser File support
- moved Papa Parse, its public type definitions, and shared utility types into direct dependencies
- added ESM/CommonJS builds, strict type contracts, behavioral and packed-consumer tests, CI, and GitHub installation instructions
