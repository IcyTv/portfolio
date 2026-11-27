import { expect, test } from 'bun:test';
import { parseMarkdown, type MarkdownNode } from './parse';
import { safeUrl, sanitizedHighlight } from './security';

function descendants(nodes: MarkdownNode[]): MarkdownNode[] {
	return nodes.flatMap((node) => [
		node,
		...('children' in node ? descendants(node.children) : []),
	]);
}

function elements(nodes: MarkdownNode[], tag: string) {
	return descendants(nodes).filter(
		(node) => node.kind === 'element' && node.tag === tag,
	);
}

function visibleText(nodes: MarkdownNode[]): string {
	return descendants(nodes)
		.filter((node) => node.kind === 'text')
		.map((node) => node.text)
		.join('');
}

test('recurses through representative GFM, references, code, and raw HTML containers', () => {
	const nodes = parseMarkdown(`# Heading *one*

# Heading *one*

Paragraph with **bold**, _emphasis_, ~~deleted~~, \`<literal>\`, &amp; and \\*escaped\\*.
A hard break.  
Next line: https://example.com and <dev@example.com>.

3. first
   - nested **item**
   - [x] done
   - [ ] pending

> quoted **text**
>
> - nested quote list

---

| Left | Right |
| :--- | ---: |
| **bold** | [relative](./docs/start.md) |

[reference][guide] ![A *badge*](./badge.svg "Badge")

[guide]: ../guide.md "Guide"

<details>
<summary>More</summary>

A <kbd>Ctrl</kbd> **combination**.

</details>

\`\`\`typescript
const code = '<script>';
\`\`\`

    indented code
`);
	expect(
		elements(nodes, 'h2').map(
			(node) => node.kind === 'element' && node.attributes.id,
		),
	).toEqual(['heading-one', 'heading-one-1']);
	expect(elements(nodes, 'strong').length).toBeGreaterThanOrEqual(4);
	expect(elements(nodes, 'del')).toHaveLength(1);
	expect(elements(nodes, 'br')).toHaveLength(1);
	expect(elements(nodes, 'hr')).toHaveLength(1);
	expect(
		elements(nodes, 'input').map(
			(node) => node.kind === 'element' && node.attributes.checked,
		),
	).toEqual([true, false]);
	expect(elements(nodes, 'ol')[0]).toMatchObject({
		attributes: { start: 3 },
	});
	expect(elements(nodes, 'td')[1]).toMatchObject({
		alignment: 'right',
	});
	expect(
		elements(nodes, 'a').some(
			(node) =>
				node.kind === 'element' &&
				node.attributes.href === '../guide.md',
		),
	).toBe(true);
	expect(elements(nodes, 'img')[0]).toMatchObject({
		attributes: { src: './badge.svg', alt: 'A badge', title: 'Badge' },
	});
	expect(elements(nodes, 'details')).toHaveLength(1);
	expect(elements(nodes, 'kbd')).toHaveLength(1);
	expect(
		descendants(nodes).filter((node) => node.kind === 'code'),
	).toHaveLength(2);
	expect(visibleText(nodes)).toContain('<literal>, & and *escaped*.');
});

test('keeps presentation out of parsed Markdown, including mixed raw HTML', () => {
	const source = `3. ordered
	- nested

- [x] task

> quote

| Left | Right |
| :--- | ---: |
| cell | [relative](./guide.md) |

Text[^note].

[^note]: Footnote.
`;
	for (const suffix of ['', '\n<span onclick="bad()">raw</span>']) {
		const nodes = parseMarkdown(source + suffix);
		const all = descendants(nodes).filter(
			(node) => node.kind === 'element',
		);
		for (const node of all) {
			expect(node.attributes.class).toBeUndefined();
			expect(node.attributes.style).toBeUndefined();
		}
		expect(elements(nodes, 'div')).toHaveLength(0);
		expect(elements(nodes, 'table')[0]).toMatchObject({
			semantic: 'table',
		});
		expect(elements(nodes, 'blockquote')[0]).toMatchObject({
			semantic: 'quote',
		});
		expect(elements(nodes, 'ol')[0]).toMatchObject({
			semantic: 'list',
			attributes: { start: 3 },
		});
		expect(all.some((node) => node.semantic === 'task-item')).toBe(true);
		expect(elements(nodes, 'th')[0]).toMatchObject({
			alignment: 'left',
			attributes: { scope: 'col' },
		});
		expect(elements(nodes, 'section')[0]).toMatchObject({
			semantic: 'footnotes',
			attributes: { 'aria-label': 'Footnotes' },
		});
		expect(all.some((node) => node.attributes.href === './guide.md')).toBe(
			true,
		);
	}
});

test('renders five GitHub alerts and repeated footnotes without leaking state', () => {
	const nodes = parseMarkdown(`Text[^note], again[^note], unknown[^missing].

> [!NOTE]
> **Nested** note.

> [!TIP]
> A tip.

> [!IMPORTANT]
> Important.

> [!WARNING]
> Warning.

> [!CAUTION]
> Caution.

[^note]: Footnote with [safe](../relative).

    Second paragraph with **formatting**.
`);
	expect(
		descendants(nodes)
			.filter((node) => node.kind === 'alert')
			.map((node) => node.kind === 'alert' && node.variant),
	).toEqual(['note', 'tip', 'important', 'warning', 'caution']);
	expect(elements(nodes, 'sup')).toHaveLength(2);
	expect(
		elements(nodes, 'a').filter(
			(node) =>
				node.kind === 'element' &&
				String(node.attributes.id).startsWith('readme-fnref'),
		),
	).toHaveLength(2);
	expect(
		elements(nodes, 'a').filter(
			(node) =>
				node.kind === 'element' && node.semantic === 'footnote-backref',
		),
	).toHaveLength(2);
	expect(visibleText(nodes)).toContain('unknown[^missing]');
	expect(visibleText(nodes)).toContain('Second paragraph with formatting');
	expect(
		elements(parseMarkdown('Another[^next].\n\n[^next]: Fresh.'), 'sup')[0],
	).toMatchObject({ children: [{ children: [{ text: '1' }] }] });
});

test('reconciles raw HTML across nested Markdown boundaries before sanitizing', () => {
	const nodes = parseMarkdown('<span>*foo</span> bar*');
	expect(nodes).toEqual([
		{
			kind: 'element',
			tag: 'p',
			attributes: {},
			children: [
				{
					kind: 'element',
					tag: 'span',
					attributes: {},
					children: [
						{
							kind: 'element',
							tag: 'em',
							attributes: {},
							children: [{ kind: 'text', text: 'foo' }],
						},
					],
				},
				{
					kind: 'element',
					tag: 'em',
					attributes: {},
					children: [{ kind: 'text', text: ' bar' }],
				},
			],
		},
	]);
	const unsafe = parseMarkdown(
		'<span onclick="bad()">*foo</span> [bar](javascript:bad)*',
	);
	expect(visibleText(unsafe)).toBe('foo bar');
	expect(elements(unsafe, 'span')[0]).toMatchObject({ attributes: {} });
	expect(elements(unsafe, 'a')).toHaveLength(0);
});

test('keeps footnote IDs unique across repeated references, labels, and headings', () => {
	const nodes = parseMarkdown(`# readme-fn-note

# readme-fn-label

# readme-fn-1

# readme-fnref-1-1

First[^a], again[^a], another[^a-2], note[^note], label[^label].

[^a]: First footnote.
[^a-2]: Second footnote.
[^note]: Note footnote.
[^label]: Label footnote.

<span id="readme-fn-1">Raw HTML cannot claim a reserved ID.</span>
`);
	const allElements = descendants(nodes).filter(
		(node) => node.kind === 'element',
	);
	const ids = allElements
		.map((node) => node.attributes.id)
		.filter((id) => id !== undefined);
	expect(new Set(ids).size).toBe(ids.length);
	const references = elements(nodes, 'sup').flatMap((node) =>
		node.kind === 'element' ? elements(node.children, 'a') : [],
	);
	expect(references).toHaveLength(5);
	for (const reference of references) {
		if (reference.kind !== 'element') continue;
		expect(ids).toContain(String(reference.attributes.href).slice(1));
		const backlinks = elements(nodes, 'a').filter(
			(node) =>
				node.kind === 'element' &&
				node.semantic === 'footnote-backref' &&
				node.attributes.href === `#${reference.attributes.id}`,
		);
		expect(backlinks).toHaveLength(1);
	}
});

test('strips executable HTML and URLs while preserving safe destinations and text', () => {
	const nodes =
		parseMarkdown(`[bad](javascript:alert%281%29) [encoded](jav&#x61;script:alert%281%29)

![bad image](data:image/svg+xml;base64,PHN2Zz4=) [safe](../a?x=1&y=2#part)

<div x-data="{}" x-init="alert(1)" data-nb-code-block onclick="alert(1)" style="position:fixed">
<script>alert('bad')</script><iframe src="https://example.com"></iframe>
<a href="java&#x09;script:alert(1)" x-on:click="alert(1)">raw bad</a>
<a href="./relative?x=1&amp;y=2">raw safe</a>
<img src="data:image/png;base64,xxx" onerror="alert(1)" />
<details open><summary>Safe summary</summary>Safe content</details>
</div>

\`\`\`unknown-<img-onerror>
<script>alert('literal')</script>
\`\`\`
`);
	const all = descendants(nodes);
	expect(elements(nodes, 'script')).toHaveLength(0);
	expect(elements(nodes, 'iframe')).toHaveLength(0);
	for (const node of all) {
		if (node.kind !== 'element') continue;
		for (const name of Object.keys(node.attributes)) {
			expect(/^(on|x-|data-)/.test(name)).toBe(false);
		}
		for (const name of ['href', 'src']) {
			if (name in node.attributes)
				expect(String(node.attributes[name])).not.toMatch(
					/javascript:|data:/i,
				);
		}
	}
	expect(
		elements(nodes, 'a').some(
			(node) =>
				node.kind === 'element' &&
				node.attributes.href === '../a?x=1&y=2#part',
		),
	).toBe(true);
	expect(
		elements(nodes, 'a').some(
			(node) =>
				node.kind === 'element' &&
				node.attributes.href === './relative?x=1&y=2',
		),
	).toBe(true);
	expect(visibleText(nodes)).toContain('bad image');
	expect(elements(nodes, 'details')[0]).toMatchObject({
		attributes: { open: '' },
	});
	expect(all.find((node) => node.kind === 'code')).toMatchObject({
		text: "<script>alert('literal')</script>",
	});
	expect(safeUrl('java\nscript:alert(1)')).toBeUndefined();
	expect(safeUrl('vbscript:alert(1)')).toBeUndefined();
	expect(safeUrl('mailto:dev@example.com')).toBe('mailto:dev@example.com');
	expect(safeUrl('#heading')).toBe('#heading');
	expect(
		sanitizedHighlight(
			'<span class="hljs-keyword" onclick="bad()">const</span><script>bad()</script>',
		),
	).toBe('<span class="hljs-keyword">const</span>');
});
