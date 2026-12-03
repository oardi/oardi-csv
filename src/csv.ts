import type { Dictionary, Optional } from '@oardi/ts-types';
import type {
	ParseConfig,
	ParseResult,
	ParseStepResult,
	UnparseConfig,
	UnparseObject,
} from 'papaparse';
import pkg from 'papaparse';
import { CsvParseError } from './csv-parse.error.js';
import type { CsvParseOptions, CsvParseResult, CsvValidationIssue } from './csv.types.js';

const { parse, unparse, Parser } = pkg;

function findEmptyPrefix(input: string, config: ParseConfig, skipEmptyLines: true | 'greedy') {
	const { comments, delimiter, delimitersToGuess, newline, quoteChar, escapeChar, fastMode } =
		config;
	const dialect = {
		comments,
		delimiter:
			typeof delimiter === 'function'
				? function (this: ParseConfig, chunk: string) {
						config.newline = this.newline;
						return delimiter.call(config, chunk);
					}
				: delimiter,
		delimitersToGuess,
		newline,
		quoteChar,
		escapeChar,
		fastMode,
	};
	// The outer parser has already handled the input BOM before preprocessing.
	const probe = parse<string[]>('', {
		...dialect,
		beforeFirstChunk: () => input,
		skipEmptyLines,
		preview: 1,
	});
	const prefix = {
		cursor: 0,
		rows: 0,
		delimiter: probe.errors.some(error => error.code === 'UndetectableDelimiter')
			? undefined
			: probe.meta.delimiter,
		newline: probe.meta.linebreak as ParseConfig['newline'],
	};
	if (probe.data.length > 0) return prefix;

	const parser = new Parser({
		...dialect,
		delimiter: probe.meta.delimiter,
		newline: prefix.newline,
		step: ({ data: [row], errors, meta }: ParseStepResult<[string[]]>) => {
			const empty =
				skipEmptyLines === 'greedy'
					? row.every(value => value.trim() === '')
					: row.length === 1 && row[0] === '';
			if (!empty || errors.length > 0) {
				parser.abort();
				return;
			}
			prefix.cursor = meta.cursor;
			prefix.rows++;
		},
	});
	parser.parse(input, 0, false);
	return prefix;
}

export class Csv {
	static unparse<T>(data: T[] | UnparseObject<T>, config?: UnparseConfig): string {
		return unparse(data, config);
	}

	/** Parse a complete CSV document. T alone does not validate the input at runtime. */
	static async parse<T = Dictionary<string>, TRow = Dictionary<string>>(
		content: string | File,
		options: CsvParseOptions<T, TRow> = {}
	): Promise<CsvParseResult<T>> {
		const {
			errorMode = 'collect',
			requiredColumns = [],
			rejectDuplicateHeaders = false,
			mapRow,
			validateRow,
			...parserOptions
		} = options;
		const config = { header: true, skipEmptyLines: 'greedy' as const, ...parserOptions };
		if (config.header === false && requiredColumns.length > 0) {
			throw new TypeError('requiredColumns requires header: true.');
		}
		if (config.header === false && rejectDuplicateHeaders) {
			throw new TypeError('rejectDuplicateHeaders requires header: true.');
		}

		const duplicateHeaders = new Set<string>();
		const skipEmptyLines = config.skipEmptyLines;
		const parsed = await new Promise<ParseResult<TRow>>((resolve, reject) => {
			let failed = false;
			let skippedPrefix = { cursor: 0, rows: 0 };
			let headerPass: 'transform' | 'retained' | 'reuse' = 'transform';
			const seenHeaders = new Set<string>();
			// FileReader invokes parser callbacks after the Promise executor has returned.
			const guard = <TThis, TArgs extends unknown[], TResult>(
				callback: (this: TThis, ...args: TArgs) => TResult,
				fallback: (...args: TArgs) => TResult
			) =>
				function (this: TThis, ...args: TArgs): TResult {
					if (!failed) {
						try {
							return callback.apply(this, args);
						} catch (error) {
							failed = true;
							reject(error);
						}
					}
					return fallback(...args);
				};
			const transformHeader =
				config.transformHeader || rejectDuplicateHeaders
					? guard(
							function (this: unknown, header: string, index: number) {
								if (index === 0) {
									if (headerPass === 'retained') headerPass = 'reuse';
									seenHeaders.clear();
								}
								if (headerPass === 'reuse') return header;
								const transformed = config.transformHeader
									? config.transformHeader.call(this, header, index)
									: header;
								if (rejectDuplicateHeaders || skippedPrefix.rows > 0) {
									const duplicate = seenHeaders.has(transformed);
									if (duplicate && rejectDuplicateHeaders)
										duplicateHeaders.add(transformed);
									seenHeaders.add(transformed);
									// Removing a blank prefix gives the real header an extra Papa Parse pass.
									// Renamed duplicates survive empty-line filtering too.
									const retained =
										skippedPrefix.rows > 0 &&
										(skipEmptyLines === 'greedy'
											? duplicate || transformed.trim() !== ''
											: index > 0 || transformed !== '');
									if (retained) headerPass = 'retained';
								}
								return transformed;
							},
							header => header
						)
					: undefined;
			const beforeFirstChunk =
				(config.header && skipEmptyLines) || config.beforeFirstChunk
					? guard(
							function (this: ParseConfig, input: string) {
								const chunk = config.beforeFirstChunk?.call(this, input) ?? input;
								if (!config.header || !skipEmptyLines || !chunk) return chunk;

								// Papa Parse renames duplicates before applying skipEmptyLines.
								const prefix = findEmptyPrefix(chunk, this, skipEmptyLines);
								skippedPrefix = prefix;
								this.delimiter = prefix.delimiter;
								this.newline = prefix.newline;
								return chunk.slice(prefix.cursor);
							},
							() => undefined
						)
					: undefined;

			parse<TRow>(content, {
				...config,
				delimiter:
					typeof config.delimiter === 'function'
						? guard(config.delimiter, () => ',')
						: config.delimiter,
				beforeFirstChunk,
				transformHeader,
				transform: config.transform && guard(config.transform, value => value),
				dynamicTyping:
					typeof config.dynamicTyping === 'function'
						? guard(config.dynamicTyping, () => false)
						: config.dynamicTyping,
				complete: result => {
					const { cursor, rows } = skippedPrefix;
					if (cursor > 0) {
						result.meta.cursor += cursor;
						for (const error of result.errors) {
							if (error.type !== 'Quotes') continue;
							if (error.row !== undefined) error.row += rows;
							if (error.index !== undefined) error.index += cursor;
						}
					}
					resolve(result);
				},
				error: reject,
			});
		});

		const result: CsvParseResult<T> = {
			data: [],
			errors: [...parsed.errors],
			meta: parsed.meta,
		};
		const missingColumns = requiredColumns.filter(
			column => !parsed.meta.fields?.includes(column)
		);
		for (const column of missingColumns) {
			result.errors.push({
				type: 'Schema',
				code: 'MissingColumn',
				message: `Missing required column: ${column}`,
			});
		}
		for (const header of duplicateHeaders) {
			result.errors.push({
				type: 'Schema',
				code: 'DuplicateHeader',
				message: `Duplicate header: ${header}`,
			});
		}

		// An invalid schema makes every row unusable; do not invoke application callbacks.
		if (missingColumns.length === 0 && duplicateHeaders.size === 0) {
			parsed.data.forEach((rawRow, rowIndex) => {
				let row: T;
				try {
					row = mapRow ? mapRow(rawRow, rowIndex) : (rawRow as unknown as T);
				} catch (error) {
					result.errors.push({
						type: 'Mapping',
						code: 'RowMappingFailed',
						message: error instanceof Error ? error.message : String(error),
						row: rowIndex,
					});
					return;
				}

				let validationResult: Optional<string | readonly CsvValidationIssue[]>;
				try {
					validationResult = validateRow?.(row, rowIndex);
				} catch (error) {
					validationResult = error instanceof Error ? error.message : String(error);
				}
				const validationIssues: readonly CsvValidationIssue[] =
					typeof validationResult === 'string'
						? [{ message: validationResult }]
						: (validationResult ?? []);
				if (validationIssues.length > 0) {
					for (const issue of validationIssues) {
						result.errors.push({
							type: 'Validation',
							code: 'RowValidationFailed',
							message: issue.message,
							row: rowIndex,
							...(issue.column === undefined ? {} : { column: issue.column }),
						});
					}
					return;
				}
				result.data.push(row);
			});
		}

		if (errorMode === 'throw' && result.errors.length > 0) {
			throw new CsvParseError(result);
		}
		return result;
	}
}
