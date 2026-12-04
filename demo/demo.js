import { Csv } from '@oardi/csv';

async function csvToJson(source) {
	const { data, errors } = await Csv.parse(source, { rejectDuplicateHeaders: true });
	const delimiterFallbackCode = 'UndetectableDelimiter';
	return {
		value: JSON.stringify(data, null, 2),
		count: data.length,
		notice: errors.some(error => error.code === delimiterFallbackCode)
			? 'No delimiter detected. A comma was used by default.'
			: '',
		errors: errors
			.filter(error => error.code !== delimiterFallbackCode)
			.map(error => {
				const row = error.row === undefined ? '' : ` · row ${error.row + 1}`;
				return `${error.code}${row}: ${error.message}`;
			}),
	};
}

async function jsonToCsv(source) {
	let rows;
	try {
		const text = typeof source === 'string' ? source : await source.text();
		rows = JSON.parse(text.replace(/^\uFEFF/, ''), (key, value) => {
			if (
				typeof value === 'number' &&
				(!Number.isFinite(value) ||
					(Number.isInteger(value) && !Number.isSafeInteger(value)))
			) {
				throw new RangeError(
					`Number in ${JSON.stringify(key)} is outside JavaScript's safe range. Use a JSON string to preserve it.`
				);
			}
			return value;
		});
	} catch (error) {
		if (error instanceof SyntaxError) throw new Error(`Invalid JSON. ${error.message}`);
		throw error;
	}

	const flatObject = row =>
		row !== null &&
		typeof row === 'object' &&
		!Array.isArray(row) &&
		Object.values(row).every(value => value === null || typeof value !== 'object');
	if (!Array.isArray(rows) || !rows.every(flatObject)) {
		throw new Error('Use an array of objects with strings, numbers, booleans, or null values.');
	}

	const fields = [...new Set(rows.flatMap(Object.keys))];
	if (rows.length && !fields.length) throw new Error('Provide at least one property to export.');
	const data = rows.map(row =>
		fields.map(field => (Object.hasOwn(row, field) ? row[field] : null))
	);
	return {
		value: fields.length ? Csv.unparse({ fields, data }, { escapeFormulae: true }) : '',
		count: rows.length,
		errors: [],
	};
}

function setupConverter(format, target, sample, convert) {
	const form = document.querySelector(`#${format}-form`);
	const input = document.querySelector(`#${format}-input`);
	const fileInput = document.querySelector(`#${format}-file`);
	const output = document.querySelector(`#${target}-output`);
	const status = form.querySelector('.status');
	const errors = form.querySelector('.errors');
	let revision = 0;

	async function run(source) {
		const current = ++revision;
		const file = typeof source === 'string' ? undefined : source;
		const prefix = file ? `${file.name} · ` : '';
		output.value = '';
		errors.replaceChildren();
		status.textContent = file ? `Reading ${file.name}…` : '';
		let result;
		try {
			result = await convert(source);
		} catch (error) {
			if (current !== revision) return;
			const message = error?.message || 'Unknown error.';
			const item = document.createElement('li');
			item.textContent = `${prefix}${message}`;
			errors.replaceChildren(item);
			status.textContent = '';
			return;
		}
		if (current !== revision) return;
		output.value = result.value;
		const rowCount = `${result.count} ${result.count === 1 ? 'row' : 'rows'} converted`;
		const notice = result.notice ? ` ${result.notice}` : '';
		status.textContent = `${prefix}${rowCount}.${notice}`;
		for (const message of result.errors) {
			const item = document.createElement('li');
			item.textContent = message;
			errors.append(item);
		}
	}

	form.addEventListener('submit', event => {
		event.preventDefault();
		fileInput.value = '';
		void run(input.value);
	});
	input.addEventListener('input', () => {
		revision++;
		fileInput.value = '';
		output.value = '';
		status.textContent = '';
		errors.replaceChildren();
	});
	fileInput.addEventListener('change', () => {
		const file = fileInput.files[0];
		if (file) void run(file);
	});

	input.value = sample;
	void run(sample);
}

setupConverter('csv', 'json', 'id,city,region\n001,Las Palmas,North\n\n002,Agaete,West', csvToJson);
setupConverter(
	'json',
	'csv',
	`[
  { "id": "001", "city": "Las Palmas", "region": "North" },
  { "id": "002", "city": "Agaete", "region": "West" }
]`,
	jsonToCsv
);

for (const example of document.querySelectorAll('.example')) {
	const button = example.querySelector('.copy');
	const code = example.querySelector('code');
	const feedback = example.querySelector('.copy-feedback');
	button.addEventListener('click', async () => {
		feedback.textContent = '';
		try {
			await navigator.clipboard.writeText(code.textContent);
			feedback.textContent = 'Copied';
		} catch {
			feedback.textContent = 'Select and copy the code manually.';
		}
	});
}
