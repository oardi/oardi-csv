// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { Csv, CsvParseError } from '@oardi/csv';
import type { CsvParseOptions } from '@oardi/csv';
import Papa from 'papaparse';

afterEach(() => vi.restoreAllMocks());

describe('Csv', () => {
	it.each([
		['omitted options', {}],
		['header: undefined', { header: undefined }],
		['skipEmptyLines: undefined', { skipEmptyLines: undefined }],
	])('reads headers, quoted fields and skips empty records with %s', async (_label, options) => {
		const result = await Csv.parse('id,name\n001,"Ada, Lovelace"\n\n  \n002,Grace\n', {
			...options,
			requiredColumns: ['id'],
		});

		expect(result.data).toEqual([
			{ id: '001', name: 'Ada, Lovelace' },
			{ id: '002', name: 'Grace' },
		]);
		expect(result.errors).toEqual([]);
	});

	it('accepts parser options and checks required columns after transforming headers', async () => {
		const result = await Csv.parse<{ id: string; age: number }>(' ID ; Age \n001;36', {
			delimiter: ';',
			transformHeader: header => header.trim().toLowerCase(),
			dynamicTyping: { age: true },
			requiredColumns: ['id', 'age'],
		});

		expect(result.data).toEqual([{ id: '001', age: 36 }]);
		expect(result.errors).toEqual([]);
	});

	it('allows disabling headers and empty-line skipping', async () => {
		const result = await Csv.parse<string[], string[]>('Ada,36\n\nGrace,40', {
			header: false,
			delimiter: ',',
			skipEmptyLines: false,
		});

		expect(result.data).toEqual([['Ada', '36'], [''], ['Grace', '40']]);
	});

	it('collects parser errors and retains parsed rows by default', async () => {
		const result = await Csv.parse('id,name\n1,Ada\n2');

		expect(result.data).toEqual([{ id: '1', name: 'Ada' }, { id: '2' }]);
		expect(result.errors).toContainEqual(expect.objectContaining({ code: 'TooFewFields' }));
	});

	it.each(['id,name\n1,Ada\n2', 'id,name\n1,"Ada'])(
		'rejects malformed CSV in strict mode: %j',
		async csv => {
			await expect(Csv.parse(csv, { errorMode: 'throw' })).rejects.toBeInstanceOf(
				CsvParseError
			);
		}
	);

	it('reports every missing column and skips row callbacks when the schema is incomplete', async () => {
		const mapRow = vi.fn();
		const result = await Csv.parse('id,name\n1,Ada', {
			requiredColumns: ['id', 'email', 'age'],
			mapRow,
		});

		expect(result.data).toEqual([]);
		expect(result.errors).toEqual([
			{ type: 'Schema', code: 'MissingColumn', message: 'Missing required column: email' },
			{ type: 'Schema', code: 'MissingColumn', message: 'Missing required column: age' },
		]);
		expect(mapRow).not.toHaveBeenCalled();
	});

	it('rejects a missing column in strict mode, including an empty document', async () => {
		await expect(
			Csv.parse('', {
				delimiter: ',',
				requiredColumns: ['id'],
				errorMode: 'throw',
			})
		).rejects.toMatchObject({
			result: { data: [], errors: [expect.objectContaining({ code: 'MissingColumn' })] },
		});
	});

	it('rejects column requirements without headers', async () => {
		await expect(
			Csv.parse('1,Ada', { header: false, requiredColumns: ['id'] })
		).rejects.toThrow('requiredColumns requires header: true.');
	});

	it.each([undefined, false])(
		'keeps automatic header renaming with rejectDuplicateHeaders: %s',
		async rejectDuplicateHeaders => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			const result = await Csv.parse('id,id\n001,002', { rejectDuplicateHeaders });

			expect(result.data).toEqual([{ id: '001', id_1: '002' }]);
			expect(result.errors).toEqual([]);
		}
	);

	it.each(['string', 'File'] as const)(
		'collects each duplicate header once and skips row callbacks for %s input',
		async input => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			const mapRow = vi.fn();
			const validateRow = vi.fn();
			const csv = 'id,name,id,id,name\n1,Ada,2,3,Grace';
			const result = await Csv.parse(
				input === 'string' ? csv : new File([csv], 'people.csv'),
				{
					rejectDuplicateHeaders: true,
					requiredColumns: ['email'],
					mapRow,
					validateRow,
				}
			);

			expect(result.data).toEqual([]);
			expect(result.errors).toEqual([
				{
					type: 'Schema',
					code: 'MissingColumn',
					message: 'Missing required column: email',
				},
				{ type: 'Schema', code: 'DuplicateHeader', message: 'Duplicate header: id' },
				{ type: 'Schema', code: 'DuplicateHeader', message: 'Duplicate header: name' },
			]);
			expect(result.meta.fields).toEqual(['id', 'name', 'id_1', 'id_2', 'name_1']);
			expect(mapRow).not.toHaveBeenCalled();
			expect(validateRow).not.toHaveBeenCalled();
		}
	);

	it('rejects transformed duplicate headers in strict mode, including quoted headers and a BOM', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		await expect(
			Csv.parse('\uFEFF" ID ";id\n001;002', {
				delimiter: ';',
				transformHeader: header => header.trim().toLowerCase(),
				rejectDuplicateHeaders: true,
				errorMode: 'throw',
			})
		).rejects.toMatchObject({
			name: 'CsvParseError',
			message: 'CSV import failed: Duplicate header: id',
			result: {
				data: [],
				errors: [
					{ type: 'Schema', code: 'DuplicateHeader', message: 'Duplicate header: id' },
				],
			},
		});
	});

	describe.each(['string', 'File'] as const)('leading blank rows with %s input', input => {
		it.each(['\n', ',,\n', '"","",""\n', '" \n ",,\r\n'])(
			'skips the empty record %j and transforms the header once',
			async prefix => {
				const newline = prefix.endsWith('\r\n') ? '\r\n' : '\n';
				const csv = `${prefix}ID,Name,Age${newline}1,Ada,36`;
				const content = input === 'string' ? csv : new File([csv], 'people.csv');
				const transformHeader = vi.fn((header: string) =>
					header ? `csv_${header.toLowerCase()}` : header
				);
				const result = await Csv.parse(content, {
					delimiter: prefix === '\n' ? ',' : undefined,
					rejectDuplicateHeaders: true,
					requiredColumns: ['csv_id', 'csv_name', 'csv_age'],
					transformHeader,
					errorMode: 'throw',
				});

				expect(result.data).toEqual([{ csv_id: '1', csv_name: 'Ada', csv_age: '36' }]);
				expect(result.errors).toEqual([]);
				expect(result.meta).toMatchObject({
					fields: ['csv_id', 'csv_name', 'csv_age'],
					cursor: csv.length,
				});
				expect(transformHeader.mock.calls).toEqual([
					['ID', 0],
					['Name', 1],
					['Age', 2],
				]);
			}
		);

		it.each([false, true] as const)(
			'keeps delimiter-only records with skipEmptyLines: %s',
			async skipEmptyLines => {
				vi.spyOn(console, 'warn').mockImplementation(() => {});
				const csv = ',,\nid,name,age\n1,Ada,36';
				const content = input === 'string' ? csv : new File([csv], 'people.csv');
				const result = await Csv.parse(content, {
					delimiter: ',',
					skipEmptyLines,
					rejectDuplicateHeaders: true,
				});

				expect(result.data).toEqual([]);
				expect(result.errors).toEqual([
					{ type: 'Schema', code: 'DuplicateHeader', message: 'Duplicate header: ' },
				]);
			}
		);

		it('skips a quoted empty record with skipEmptyLines: true', async () => {
			const csv = '""\nid,name\n1,Ada';
			const content = input === 'string' ? csv : new File([csv], 'people.csv');
			const result = await Csv.parse(content, {
				delimiter: ',',
				skipEmptyLines: true,
				transformHeader: header => header || 'unnamed',
				errorMode: 'throw',
			});

			expect(result.data).toEqual([{ id: '1', name: 'Ada' }]);
		});

		it('preserves automatic duplicate renaming after transforming the header', async () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			const csv = ',,\nid,ID\n1,2';
			const content = input === 'string' ? csv : new File([csv], 'people.csv');
			const result = await Csv.parse(content, {
				delimiter: ',',
				transformHeader: header => `csv_${header.toLowerCase()}`,
				errorMode: 'throw',
			});

			expect(result.data).toEqual([{ csv_id: '1', csv_id_1: '2' }]);
			expect(result.meta.renamedHeaders).toEqual({ csv_id_1: 'csv_id' });
		});

		it('transforms the next record if the first transformed header is discarded', async () => {
			const csv = '\nignored\nid\n1';
			const content = input === 'string' ? csv : new File([csv], 'people.csv');
			const result = await Csv.parse(content, {
				delimiter: ',',
				transformHeader: header => (header === 'ignored' ? '' : `csv_${header}`),
				requiredColumns: ['csv_id'],
				errorMode: 'throw',
			});

			expect(result.data).toEqual([{ csv_id: '1' }]);
		});

		it('uses the delimiter callback once after detecting line endings', async () => {
			const body = '# comment\r\n;;\r\nid;;name\r\n1;;Ada';
			const csv = `preamble\r\n${body}`;
			const content = input === 'string' ? csv : new File([csv], 'people.csv');
			const delimiter = vi.fn(function (this: CsvParseOptions, _chunk: string) {
				return this.newline === '\r\n' ? ';;' : ',';
			});
			const result = await Csv.parse(content, {
				beforeFirstChunk: chunk => chunk.slice('preamble\r\n'.length),
				comments: '#',
				delimiter,
				errorMode: 'throw',
			});

			expect(delimiter).toHaveBeenCalledExactlyOnceWith(body);
			expect(result.data).toEqual([{ id: '1', name: 'Ada' }]);
		});

		it('preserves quote error positions after skipping empty records', async () => {
			const csv = ',\nid,name\n1,"Ada';
			const content = input === 'string' ? csv : new File([csv], 'people.csv');
			const result = await Csv.parse(content, { delimiter: ',' });

			expect(result.errors).toEqual([
				expect.objectContaining({
					code: 'MissingQuotes',
					row: 2,
					index: csv.indexOf('Ada'),
				}),
			]);
		});

		it.each(['', '\n', '\n\n'])(
			'accepts a single unnamed column after %j in collect and throw modes',
			async prefix => {
				const csv = `${prefix}id,\n001,002`;
				const content = input === 'string' ? csv : new File([csv], 'people.csv');
				for (const errorMode of ['collect', 'throw'] as const) {
					const result = await Csv.parse(content, {
						delimiter: ',',
						rejectDuplicateHeaders: true,
						errorMode,
					});

					expect(result.data).toEqual([{ id: '001', '': '002' }]);
					expect(result.errors).toEqual([]);
					expect(result.meta.fields).toEqual(['id', '']);
				}
			}
		);

		it.each(['\n', ' \t\n'])(
			'rejects transformed duplicate headers after %j in collect and throw modes',
			async prefix => {
				const csv = `${prefix} ID ,id\n001,002`;
				const content = input === 'string' ? csv : new File([csv], 'people.csv');
				const mapRow = vi.fn();
				const validateRow = vi.fn();
				const options: CsvParseOptions = {
					delimiter: ',',
					transformHeader: header => header.trim().toLowerCase(),
					rejectDuplicateHeaders: true,
					mapRow,
					validateRow,
				};
				const result = await Csv.parse(content, options);

				expect(result.data).toEqual([]);
				expect(result.errors).toEqual([
					{ type: 'Schema', code: 'DuplicateHeader', message: 'Duplicate header: id' },
				]);
				await expect(
					Csv.parse(content, { ...options, errorMode: 'throw' })
				).rejects.toMatchObject({ name: 'CsvParseError', result });
				expect(mapRow).not.toHaveBeenCalled();
				expect(validateRow).not.toHaveBeenCalled();
			}
		);

		it('accepts unique transformed headers including an unnamed column after skipped blank rows', async () => {
			const csv = '\n \t\n ID , \n001,Ada';
			const result = await Csv.parse(
				input === 'string' ? csv : new File([csv], 'people.csv'),
				{
					delimiter: ',',
					transformHeader: header => header.trim().toLowerCase(),
					rejectDuplicateHeaders: true,
					errorMode: 'throw',
				}
			);

			expect(result.data).toEqual([{ id: '001', '': 'Ada' }]);
			expect(result.errors).toEqual([]);
		});
	});

	it('accepts unique headers without treating repeated transformation passes as duplicates', async () => {
		const result = await Csv.parse('id,name\n001,Ada', {
			transformHeader: header => `column_${header}`,
			rejectDuplicateHeaders: true,
		});

		expect(result.data).toEqual([{ column_column_id: '001', column_column_name: 'Ada' }]);
		expect(result.errors).toEqual([]);
	});

	it('retains duplicate-header detection across browser File chunks', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const originalChunkSize = Papa.LocalChunkSize;
		Papa.LocalChunkSize = 12;
		try {
			const result = await Csv.parse(
				new File(['id,id\n001,002\n003,004\n005,006'], 'people.csv'),
				{
					rejectDuplicateHeaders: true,
				}
			);

			expect(result.data).toEqual([]);
			expect(result.errors).toEqual([
				{ type: 'Schema', code: 'DuplicateHeader', message: 'Duplicate header: id' },
			]);
		} finally {
			Papa.LocalChunkSize = originalChunkSize;
		}
	});

	it('requires header mode when rejecting duplicate headers', async () => {
		await expect(
			Csv.parse('1,1', { header: false, rejectDuplicateHeaders: true })
		).rejects.toThrow('rejectDuplicateHeaders requires header: true.');
		const result = await Csv.parse<string[], string[]>('1,1', {
			header: false,
			rejectDuplicateHeaders: false,
		});
		expect(result.data).toEqual([['1', '1']]);
	});

	it('maps rows before validating and excludes rejected rows from collected data', async () => {
		const result = await Csv.parse<{ name: string; age: number }>(
			'name,age\nAda,36\nGrace,invalid\nLinus,55',
			{
				mapRow: row => ({ name: row['name'], age: Number(row['age']) }),
				validateRow: row =>
					Number.isFinite(row.age) ? undefined : 'Age must be a number.',
			}
		);

		expect(result.data).toEqual([
			{ name: 'Ada', age: 36 },
			{ name: 'Linus', age: 55 },
		]);
		expect(result.errors).toEqual([
			{
				type: 'Validation',
				code: 'RowValidationFailed',
				message: 'Age must be a number.',
				row: 1,
			},
		]);
	});

	it.each(['string', 'File'])(
		'collects all validation issues per mapped row from %s input',
		async input => {
			const text = ' Name , Age \nAda,36\n\n,-1\nLinus,55';
			const result = await Csv.parse(
				input === 'File' ? new File([text], 'people.csv') : text,
				{
					transformHeader: header => header.trim().toLowerCase(),
					mapRow: row => ({ name: row['name'], age: Number(row['age']) }),
					validateRow: row => {
						const issues = [];
						if (!row.name)
							issues.push({ column: 'name', message: 'Name is required.' });
						if (row.age < 0)
							issues.push({ column: 'age', message: 'Age must be non-negative.' });
						return issues;
					},
				}
			);

			expect(result.data).toEqual([
				{ name: 'Ada', age: 36 },
				{ name: 'Linus', age: 55 },
			]);
			expect(result.errors).toEqual([
				{
					type: 'Validation',
					code: 'RowValidationFailed',
					message: 'Name is required.',
					row: 1,
					column: 'name',
				},
				{
					type: 'Validation',
					code: 'RowValidationFailed',
					message: 'Age must be non-negative.',
					row: 1,
					column: 'age',
				},
			]);
			expect(result.meta.fields).toEqual(['name', 'age']);
		}
	);

	it('preserves readonly validation issues, empty messages and optional column identifiers', async () => {
		const issues = Object.freeze([
			Object.freeze({ message: '' }),
			Object.freeze({ column: '', message: 'Unnamed field.' }),
			Object.freeze({ column: 'derived', message: 'Derived value is invalid.' }),
		]);
		const result = await Csv.parse('id,name\n1,Ada', { validateRow: () => issues });

		expect(result.data).toEqual([]);
		expect(result.errors).toEqual([
			{ type: 'Validation', code: 'RowValidationFailed', message: '', row: 0 },
			{
				type: 'Validation',
				code: 'RowValidationFailed',
				message: 'Unnamed field.',
				row: 0,
				column: '',
			},
			{
				type: 'Validation',
				code: 'RowValidationFailed',
				message: 'Derived value is invalid.',
				row: 0,
				column: 'derived',
			},
		]);
		expect(result.errors[0]).not.toHaveProperty('column');
	});

	it('includes all validation issues and subsequent valid rows in strict failures', async () => {
		await expect(
			Csv.parse('id,name\n1,Ada\n2,Grace\n3,Linus', {
				errorMode: 'throw',
				validateRow: (_row, rowIndex) =>
					rowIndex === 1
						? [{ column: 'id', message: 'Invalid ID.' }, { message: 'Invalid record.' }]
						: [],
			})
		).rejects.toMatchObject({
			name: 'CsvParseError',
			message: 'CSV import failed at data row 2: Invalid ID.',
			result: {
				data: [
					{ id: '1', name: 'Ada' },
					{ id: '3', name: 'Linus' },
				],
				errors: [
					{
						type: 'Validation',
						code: 'RowValidationFailed',
						message: 'Invalid ID.',
						row: 1,
						column: 'id',
					},
					{
						type: 'Validation',
						code: 'RowValidationFailed',
						message: 'Invalid record.',
						row: 1,
					},
				],
			},
		});
	});

	it('reports mapping failures while continuing with subsequent rows', async () => {
		const result = await Csv.parse('id,name\n1,Ada\n2,Grace', {
			mapRow: row => {
				if (row['id'] === '1') throw new Error('Unsupported ID.');
				return row;
			},
		});

		expect(result.data).toEqual([{ id: '2', name: 'Grace' }]);
		expect(result.errors).toEqual([
			{
				type: 'Mapping',
				code: 'RowMappingFailed',
				message: 'Unsupported ID.',
				row: 0,
			},
		]);
	});

	it('uses logical data row indexes even with skipped blanks and multiline quoted fields', async () => {
		const indexes: number[] = [];
		const result = await Csv.parse('id,name\n\n1,"Ada\nLovelace"\n\n2,Grace', {
			validateRow: (_row, rowIndex) => {
				indexes.push(rowIndex);
				return rowIndex === 1 ? 'Rejected row.' : undefined;
			},
		});

		expect(indexes).toEqual([0, 1]);
		expect(result.errors[0]).toMatchObject({ row: 1 });
	});

	it('includes partial results and a readable row number in strict validation failures', async () => {
		await expect(
			Csv.parse('id,name\n1,Ada\n2,Grace', {
				errorMode: 'throw',
				validateRow: (_row, rowIndex) =>
					rowIndex === 1 ? 'Name is not allowed.' : undefined,
			})
		).rejects.toMatchObject({
			name: 'CsvParseError',
			message: 'CSV import failed at data row 2: Name is not allowed.',
			result: {
				data: [{ id: '1', name: 'Ada' }],
				errors: [expect.objectContaining({ row: 1 })],
			},
		});
	});

	it('collects exceptions from validators, including empty error messages', async () => {
		const result = await Csv.parse('id,name\n1,Ada', {
			validateRow: () => {
				throw new Error('');
			},
		});

		expect(result.data).toEqual([]);
		expect(result.errors[0]).toMatchObject({
			code: 'RowValidationFailed',
			message: '',
			row: 0,
		});
	});

	it('parses browser Files and forwards their encoding', async () => {
		const readAsText = vi.spyOn(FileReader.prototype, 'readAsText');
		const file = new File(['id;name\n1;Ada'], 'people.csv');
		const result = await Csv.parse(file, { delimiter: ';', encoding: 'utf-8' });

		expect(result.data).toEqual([{ id: '1', name: 'Ada' }]);
		expect(readAsText).toHaveBeenCalledWith(expect.any(Blob), 'utf-8');
	});

	it('rejects file reading failures even in collect mode', async () => {
		const error = new DOMException('Cannot read file.', 'NotReadableError');
		vi.spyOn(FileReader.prototype, 'error', 'get').mockReturnValue(error);
		vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (
			this: FileReader
		) {
			this.dispatchEvent(new ProgressEvent('error'));
		});

		await expect(Csv.parse(new File(['id,name'], 'people.csv'))).rejects.toBe(error);
	});

	it('preserves parser callback arguments and results for browser Files', async () => {
		const delimiter = vi.fn(() => ';');
		const beforeFirstChunk = vi.fn((chunk: string) => chunk.replace('preamble\n', ''));
		const transformHeader = vi.fn((header: string) => header.trim().toLowerCase());
		const transform = vi.fn((value: string) => value.trim());
		const dynamicTyping = vi.fn((field: string | number) => field === 'age');
		const csv = 'preamble\n Name ; Age \n Ada ; 36 ';
		const result = await Csv.parse(new File([csv], 'people.csv'), {
			delimiter,
			beforeFirstChunk,
			transformHeader,
			transform,
			dynamicTyping,
		});

		expect(result.data).toEqual([{ name: 'Ada', age: 36 }]);
		expect(result.errors).toEqual([]);
		expect(beforeFirstChunk).toHaveBeenCalledWith(csv);
		expect(delimiter).toHaveBeenCalledWith(' Name ; Age \n Ada ; 36 ');
		expect(transformHeader).toHaveBeenCalledWith(' Name ', 0);
		expect(transform).toHaveBeenCalledWith(' 36 ', 'age');
		expect(dynamicTyping).toHaveBeenCalledWith('age');
	});

	describe.each(['string', 'File'] as const)(
		'parser callback exceptions with %s input',
		input => {
			it.each(['collect', 'throw'] as const)('rejects in %s mode', async errorMode => {
				const failure = new Error('Invalid CSV value.');
				for (const callback of [
					'delimiter',
					'beforeFirstChunk',
					'transformHeader',
					'transform',
					'dynamicTyping',
				] as const) {
					const mapRow = vi.fn();
					const validateRow = vi.fn();
					const throwingCallback = vi.fn(() => {
						throw failure;
					});
					const options: CsvParseOptions = {
						errorMode,
						mapRow,
						validateRow,
						[callback]: throwingCallback,
					};
					const csv = 'id,name\n1,Ada\n2,Grace';
					const content = input === 'string' ? csv : new File([csv], 'people.csv');

					await expect(Csv.parse(content, options)).rejects.toBe(failure);
					expect(throwingCallback).toHaveBeenCalledTimes(1);
					expect(mapRow).not.toHaveBeenCalled();
					expect(validateRow).not.toHaveBeenCalled();
				}
			});
		}
	);

	it('exports an explicit column order with configurable CSV formatting', () => {
		expect(
			Csv.unparse([{ name: 'Ada, Lovelace', id: '001' }], {
				columns: ['id', 'name'],
				delimiter: ';',
				newline: '\n',
			})
		).toBe('id;name\n001;Ada, Lovelace');
	});

	it('round-trips quoted delimiters, quotes and multiline values', async () => {
		const data = [{ id: '001', name: 'Ada, "Lovelace"\nNotes' }];
		const result = await Csv.parse(Csv.unparse(data));

		expect(result.data).toEqual(data);
		expect(result.errors).toEqual([]);
	});
});
