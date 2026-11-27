import { expect, test } from 'bun:test';
import { readFile, readdir } from 'node:fs/promises';
import { transform } from '@astrojs/compiler';

const directory = new URL('.', import.meta.url);

test('Markdown node components compile without Astro errors', async () => {
	const files = (await readdir(directory)).filter((file) =>
		file.endsWith('.astro'),
	);
	for (const file of files) {
		const source = await readFile(new URL(file, directory), 'utf8');
		const result = await transform(source, { filename: file });
		expect(
			result.diagnostics.filter(
				(diagnostic) => diagnostic.severity === 1,
			),
		).toEqual([]);
	}
});

test('node dispatcher contains only component mapping and recursion', async () => {
	const source = await readFile(new URL('Nodes.astro', directory), 'utf8');
	const template = source.split('---')[2]!;
	expect(template).not.toMatch(/<(?:div|table|a|p|span|style)\b/);
	expect(source).not.toMatch(
		/class[:=]|style[:=]|node\.attributes|node\.alignment/,
	);
	expect(template).toContain('<Component node={node}>');
	expect(template).toContain('<Astro.self nodes={node.children} />');
});

test('ordinary Markdown links remain unstyled', async () => {
	const source = await readFile(new URL('Link.astro', directory), 'utf8');
	expect(source).toContain('<a {...node.attributes}><slot /></a>');
	expect(source).not.toMatch(/<style|class[:=]/);
});
