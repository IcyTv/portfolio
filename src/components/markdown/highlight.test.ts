import { expect, test } from 'bun:test';
import type { Language } from 'highlight.js';
import hljs from './highlight';
import { fixNixAttributes } from './nix';

const cases = [
	{
		name: 'attributes at the start of a block',
		text: 'languages.c = {};',
		attributes: ['languages.c'],
	},
	{
		name: 'a single-letter attribute at the start of a block',
		text: 'x = true;',
		attributes: ['x'],
	},
	{
		name: 'attributes after a line comment',
		text: '# comment\nlanguages.c = {};',
		attributes: ['languages.c'],
	},
	{
		name: 'attributes after a block comment',
		text: '/* comment */\nlanguages.c = {};',
		attributes: ['languages.c'],
	},
	{
		name: 'attributes in nested sets without padding',
		text: '{outer = {inner = true;next = {};};last = false;}',
		attributes: ['outer', 'inner', 'next', 'last'],
	},
	{
		name: 'attributes in nested sets after comments',
		text: '{\nouter = {\n# comment\ninner = true;\n};\n}',
		attributes: ['outer', 'inner'],
	},
	{
		name: 'indented attributes',
		text: '  languages.c = {};',
		attributes: ['languages.c'],
	},
];

for (const { name, text, attributes } of cases) {
	test(`highlights complete Nix ${name}`, () => {
		const result = hljs.highlight(text, { language: 'nix' });
		expect(result.errorRaised).toBeUndefined();
		expect(
			[
				...result.value.matchAll(
					/<span class="hljs-attr">([^<]+)<\/span>/g,
				),
			].map((match) => match[1]),
		).toEqual(attributes);
		expect(result.value.replace(/<[^>]*>/g, '')).toBe(text);
	});
}

test('preserves upstream highlighting when the attribute mode no longer matches', () => {
	const language: Language = {
		name: 'Changed Nix',
		contains: [{ scope: 'keyword', match: /let/ }],
	};
	const original = structuredClone(language);
	expect(fixNixAttributes(language)).toBe(language);
	expect(language).toEqual(original);

	const isolated = hljs.newInstance();
	isolated.registerLanguage('nix', () => fixNixAttributes(language));
	expect(isolated.getLanguage('nix')).toBe(language);
	expect(isolated.highlight('let', { language: 'nix' }).value).toBe(
		'<span class="hljs-keyword">let</span>',
	);
});

test('keeps JavaScript highlighting unchanged', () => {
	const result = hljs.highlight('const answer = 42;', {
		language: 'javascript',
	});
	expect(result.errorRaised).toBeUndefined();
	expect(result.value).toBe(
		'<span class="hljs-keyword">const</span> answer = <span class="hljs-number">42</span>;',
	);
});

test('registers the fixed grammar for the nixos alias', () => {
	expect(
		hljs.highlight('languages.c = {};', { language: 'nixos' }).value,
	).toContain('<span class="hljs-attr">languages.c</span>');
});
