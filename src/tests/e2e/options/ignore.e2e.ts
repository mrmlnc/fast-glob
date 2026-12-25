import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
	after,
	before,
	describe,
	it,
} from 'mocha';
import * as fg from '../../../index.js';
import * as tests from '../../index.js';
import type { FileSystemAdapter } from '../../../types/index.js';
import * as runner from '../runner.js';

runner.suite('Options Ignore', {
	tests: [
		{
			pattern: 'fixtures/**/*',
			options: {
				ignore: ['**/*.md'],
			},
		},
		{
			pattern: 'fixtures/**/*',
			options: {
				ignore: ['!**/*.md'],
			},
		},
	],
});

function createBlockingFs(blockedDirectory: string): Partial<FileSystemAdapter> {
	const resolvedBlockedDirectory = path.resolve(blockedDirectory);

	return {
		readdir(directory, options, callback) {
			if (path.resolve(directory) === resolvedBlockedDirectory) {
				callback(tests.errno.getEperm(), []);
				return;
			}

			fs.promises.readdir(directory, options).then(
				(entries) => {
					callback(null, entries);
				},
				(error: unknown) => {
					callback(error as NodeJS.ErrnoException, []);
				},
			);
		},
		readdirSync(directory, options) {
			if (path.resolve(directory) === resolvedBlockedDirectory) {
				throw tests.errno.getEperm();
			}

			return fs.readdirSync(directory, options);
		},
	};
}

async function readStream(patterns: string | readonly string[], options?: fg.Options): Promise<string[]> {
	const entries: string[] = [];
	const stream = fg.globStream(patterns, options);

	for await (const entry of stream) {
		entries.push(entry as string);
	}

	return entries;
}

describe('Options Ignore (dot directories)', () => {
	const context = {
		directory: '',
	};

	before(() => {
		context.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fast-glob-ignore-dot-'));

		fs.mkdirSync(path.join(context.directory, '.hidden', 'ignored'), { recursive: true });
		fs.writeFileSync(path.join(context.directory, '.hidden', 'keep.md'), '');
		fs.writeFileSync(path.join(context.directory, '.hidden', 'ignored', 'secret.md'), '');
	});

	after(() => {
		fs.rmSync(context.directory, { recursive: true, force: true });
	});

	const exclusionCases: Array<{
		name: string;
		patterns: string | readonly string[];
		options?: fg.Options;
	}> = [
		{
			name: 'negative static directory pattern under explicit dot directory',
			patterns: ['.hidden/**/*', '!**/ignored'],
		},
		{
			name: 'ignore static directory pattern under explicit dot directory',
			patterns: '.hidden/**/*',
			options: { ignore: ['**/ignored'] },
		},
		{
			name: 'negative static directory pattern under negated extglob matching dot directory',
			patterns: ['!(other)/**/*', '!**/ignored'],
		},
	];

	for (const testCase of exclusionCases) {
		it(`should exclude directory under hidden parent for ${testCase.name} (sync)`, () => {
			const actual = fg.globSync(testCase.patterns, { cwd: context.directory, ...testCase.options });

			assert.deepStrictEqual(actual, ['.hidden/keep.md']);
		});

		it(`should exclude directory under hidden parent for ${testCase.name} (async)`, async () => {
			const actual = await fg.glob(testCase.patterns, { cwd: context.directory, ...testCase.options });

			assert.deepStrictEqual(actual, ['.hidden/keep.md']);
		});

		it(`should exclude directory under hidden parent for ${testCase.name} (stream)`, async () => {
			const actual = await readStream(testCase.patterns, { cwd: context.directory, ...testCase.options });

			assert.deepStrictEqual(actual, ['.hidden/keep.md']);
		});
	}

	it('should not traverse ignored directory under hidden parent when dot is false (sync)', () => {
		const blockedDirectory = path.join(context.directory, '.hidden', 'ignored');
		const actual = fg.globSync('.hidden/**/*', {
			cwd: context.directory,
			ignore: ['**/ignored/**'],
			fs: createBlockingFs(blockedDirectory),
		});

		assert.deepStrictEqual(actual, ['.hidden/keep.md']);
	});

	it('should not traverse ignored directory under hidden parent when dot is false (async)', async () => {
		const blockedDirectory = path.join(context.directory, '.hidden', 'ignored');
		const actual = await fg.glob('.hidden/**/*', {
			cwd: context.directory,
			ignore: ['**/ignored/**'],
			fs: createBlockingFs(blockedDirectory),
		});

		assert.deepStrictEqual(actual, ['.hidden/keep.md']);
	});

	it('should not traverse ignored directory under hidden parent when dot is false (stream)', async () => {
		const blockedDirectory = path.join(context.directory, '.hidden', 'ignored');
		const actual = await readStream('.hidden/**/*', {
			cwd: context.directory,
			ignore: ['**/ignored/**'],
			fs: createBlockingFs(blockedDirectory),
		});

		assert.deepStrictEqual(actual, ['.hidden/keep.md']);
	});

	it('should not traverse ignored hidden directory matched by negated extglob when dot is false (sync)', () => {
		const blockedDirectory = path.resolve('fixtures', '.directory');
		const actual = fg.globSync('fixtures/!(ignore)/**/*', {
			ignore: ['fixtures/**'],
			fs: createBlockingFs(blockedDirectory),
		});

		assert.deepStrictEqual(actual, []);
	});

	it('should not traverse ignored hidden directory matched by negated extglob when dot is false (async)', async () => {
		const blockedDirectory = path.resolve('fixtures', '.directory');
		const actual = await fg.glob('fixtures/!(ignore)/**/*', {
			ignore: ['fixtures/**'],
			fs: createBlockingFs(blockedDirectory),
		});

		assert.deepStrictEqual(actual, []);
	});

	it('should not traverse ignored hidden directory matched by negated extglob when dot is false (stream)', async () => {
		const blockedDirectory = path.resolve('fixtures', '.directory');
		const actual = await readStream('fixtures/!(ignore)/**/*', {
			ignore: ['fixtures/**'],
			fs: createBlockingFs(blockedDirectory),
		});

		assert.deepStrictEqual(actual, []);
	});
});
