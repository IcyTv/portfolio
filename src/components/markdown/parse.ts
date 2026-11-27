import { randomUUID } from 'node:crypto';
import { decodeHTMLAttribute, decodeHTMLStrict, escapeText } from 'entities';
import GithubSlugger from 'github-slugger';
import { Marked, type MarkedToken, type Token, type Tokens } from 'marked';
import markedFootnote, {
	type FootnoteRef,
	type Footnotes,
} from 'marked-footnote';
import { safeUrl, sanitizedHtmlFragment } from './security';

/** Generated Markdown roles survive HTML reconciliation; raw HTML cannot set them. */
type ElementSemantics = {
	semantic?:
		| 'list'
		| 'list-item'
		| 'task-item'
		| 'quote'
		| 'table'
		| 'footnotes'
		| 'footnote-label'
		| 'footnote-backref';
	alignment?: 'left' | 'center' | 'right';
};

type PendingNode =
	| Exclude<MarkdownNode, { kind: 'element' | 'alert' }>
	| { kind: 'raw'; html: string }
	| ({
			kind: 'element';
			tag: string;
			attributes: Record<string, string | number | boolean>;
			children: PendingNode[];
	  } & ElementSemantics)
	| { kind: 'alert'; variant: AlertKind; children: PendingNode[] };

export type MarkdownNode =
	| { kind: 'text'; text: string }
	| ({
			kind: 'element';
			tag: string;
			attributes: Record<string, string | number | boolean>;
			children: MarkdownNode[];
	  } & ElementSemantics)
	| { kind: 'code'; text: string; language?: string }
	| { kind: 'alert'; variant: AlertKind; children: MarkdownNode[] };

export type AlertKind = 'note' | 'tip' | 'important' | 'warning' | 'caution';

const text = (value: string): MarkdownNode => ({ kind: 'text', text: value });
const element = (
	tag: string,
	children: PendingNode[] = [],
	attributes: Record<string, string | number | boolean> = {},
	semantics: ElementSemantics = {},
): PendingNode => ({
	kind: 'element',
	tag,
	attributes,
	children,
	...semantics,
});

/** Text for image alternatives and heading anchors, never interpreted as markup. */
function plainText(tokens: Token[]): string {
	return tokens
		.map((token) => {
			if (token.type === 'html') return '';
			if (token.type === 'br') return '\n';
			if (token.type === 'codespan' || token.type === 'escape')
				return String(token.text);
			if ('tokens' in token && token.tokens)
				return plainText(token.tokens);
			return decodeHTMLStrict(String('text' in token ? token.text : ''));
		})
		.join('');
}

/** One lexer and slugger per document: no references or IDs leak across READMEs. */
export function parseMarkdown(source: string): MarkdownNode[] {
	const markdown = new Marked({ gfm: true }, markedFootnote());
	const tokens = markdown.lexer(source);
	const slugger = new GithubSlugger();
	const placeholder = `data-md-${randomUUID()}`;
	const generated: PendingNode[] = [];
	let hasRawHtml = false;

	function fromDom(node: Node): MarkdownNode[] {
		if (node.nodeType === 3) return [text(node.textContent ?? '')];
		if (node.nodeType !== 1) return [];
		const html = node as Element;
		const children = Array.from(html.childNodes).flatMap(fromDom);
		const index = html.getAttribute(placeholder);
		const original = index === null ? undefined : generated[Number(index)];
		if (original) {
			if (original.kind === 'element' || original.kind === 'alert') {
				return [{ ...original, children }];
			}
			if (original.kind === 'code') return [original];
		}
		return [
			{
				kind: 'element',
				tag: html.localName,
				children,
				attributes: Object.fromEntries(
					Array.from(html.attributes).map((attribute) => [
						attribute.name,
						attribute.value,
					]),
				),
			},
		];
	}

	function serialize(node: PendingNode): string {
		if (node.kind === 'raw') return node.html;
		if (node.kind === 'text') return escapeText(node.text);
		const index = generated.push(node) - 1;
		// Only opaque leaves use placeholders. Markdown containers must participate
		// in the same HTML parse as raw tags, including crossed inline boundaries.
		const tag =
			node.kind === 'code'
				? 'pre'
				: node.kind === 'alert'
					? 'blockquote'
					: node.tag === 'input'
						? 'span'
						: node.tag === 'section'
							? 'div'
							: node.tag;
		const opening = `<${tag} ${placeholder}="${index}">`;
		if (['br', 'hr', 'img', 'wbr'].includes(tag)) return opening;
		return `${opening}${'children' in node ? node.children.map(serialize).join('') : ''}</${tag}>`;
	}

	function sequence(items: Token[]): PendingNode[] {
		return items.flatMap(convert);
	}

	function referenceId(token: FootnoteRef): string {
		return `readme-fnref-${token.id}-${token.index + 1}`;
	}

	function headingId(value: string): string {
		let id = slugger.slug(value);
		while (id.startsWith('readme-fn')) id = slugger.slug(`heading-${id}`);
		return id;
	}

	function footnoteReference(token: FootnoteRef): PendingNode {
		return element('sup', [
			element('a', [text(token.id)], {
				id: referenceId(token),
				href: `#readme-fn-${token.id}`,
				'aria-describedby': 'readme-fn-label',
			}),
		]);
	}

	function footnotes(token: Footnotes): PendingNode[] {
		if (!token.items.length) return [];
		return [
			element(
				'section',
				[
					element(
						'h2',
						[text('Footnotes')],
						{ id: 'readme-fn-label' },
						{ semantic: 'footnote-label' },
					),
					element(
						'ol',
						token.items.map((item) => {
							const id = item.refs[0]!.id;
							return element(
								'li',
								[
									...sequence(item.content),
									...item.refs.map((reference) =>
										element(
											'a',
											[text('↩')],
											{
												href: `#${referenceId(reference)}`,
												'aria-label': `Back to reference ${reference.id}${reference.index ? ` (${reference.index + 1})` : ''}`,
											},
											{ semantic: 'footnote-backref' },
										),
									),
								],
								{
									id: `readme-fn-${id}`,
								},
								{ semantic: 'list-item' },
							);
						}),
						{},
						{ semantic: 'list' },
					),
				],
				{ 'aria-label': 'Footnotes' },
				{ semantic: 'footnotes' },
			),
		];
	}

	function blockquote(token: Tokens.Blockquote): PendingNode {
		const first = token.tokens[0] as MarkedToken | undefined;
		if (first?.type === 'paragraph') {
			const marker =
				/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]*\n|[ \t]*$)/.exec(
					first.text,
				);
			const firstInline = first.tokens[0];
			if (
				marker &&
				firstInline?.type === 'text' &&
				firstInline.text.startsWith(marker[0])
			) {
				const remaining = [
					{
						...firstInline,
						text: firstInline.text.slice(marker[0].length),
					},
					...first.tokens.slice(1),
				];
				const body = remaining.some(
					(part) => part.type !== 'text' || part.text,
				)
					? [
							{ ...first, tokens: remaining },
							...token.tokens.slice(1),
						]
					: token.tokens.slice(1);
				return {
					kind: 'alert',
					variant: marker[1]!.toLowerCase() as AlertKind,
					children: sequence(body),
				};
			}
		}
		return element(
			'blockquote',
			sequence(token.tokens),
			{},
			{ semantic: 'quote' },
		);
	}

	// Marked includes an open-ended Generic token in Token. Narrow core tokens
	// explicitly at this boundary rather than letting its `any` fields leak out.
	function convert(input: Token): PendingNode[] {
		if (input.type === 'footnoteRef')
			return [footnoteReference(input as FootnoteRef)];
		if (input.type === 'footnote' || input.type === 'footnotes') return [];
		const token = input as MarkedToken;
		switch (token.type) {
			case 'space':
			case 'def':
				return [];
			case 'heading':
				return [
					element(
						`h${Math.min(token.depth + 1, 6)}`,
						sequence(token.tokens),
						{ id: headingId(plainText(token.tokens)) },
					),
				];
			case 'html':
				hasRawHtml = true;
				return [{ kind: 'raw', html: token.text }];
			case 'paragraph':
				return [element('p', sequence(token.tokens))];
			case 'text':
				return token.tokens
					? sequence(token.tokens)
					: [text(decodeHTMLStrict(token.text))];
			case 'escape':
			case 'codespan':
				return token.type === 'codespan'
					? [element('code', [text(token.text)])]
					: [text(token.text)];
			case 'strong':
			case 'em':
			case 'del':
				return [element(token.type, sequence(token.tokens))];
			case 'br':
			case 'hr':
				return [element(token.type)];
			case 'code':
				return [
					{ kind: 'code', text: token.text, language: token.lang },
				];
			case 'blockquote':
				return [blockquote(token as Tokens.Blockquote)];
			case 'list':
				return [
					element(
						token.ordered ? 'ol' : 'ul',
						token.items.map((item: Tokens.ListItem) =>
							element(
								'li',
								sequence(item.tokens),
								{},
								{
									semantic: item.task
										? 'task-item'
										: 'list-item',
								},
							),
						),
						{
							...(token.ordered && token.start !== 1
								? { start: token.start }
								: {}),
						},
						{ semantic: 'list' },
					),
				];
			case 'checkbox':
				return [
					element('input', [], {
						type: 'checkbox',
						disabled: true,
						checked: token.checked,
						'aria-label': token.checked
							? 'Completed task'
							: 'Incomplete task',
					}),
					text(' '),
				];
			case 'table': {
				const cell = (value: Tokens.TableCell, header: boolean) =>
					element(
						header ? 'th' : 'td',
						sequence(value.tokens),
						header ? { scope: 'col' } : {},
						value.align ? { alignment: value.align } : {},
					);
				return [
					element(
						'table',
						[
							element('thead', [
								element(
									'tr',
									token.header.map(
										(value: Tokens.TableCell) =>
											cell(value, true),
									),
								),
							]),
							element(
								'tbody',
								token.rows.map((row: Tokens.TableCell[]) =>
									element(
										'tr',
										row.map((value) => cell(value, false)),
									),
								),
							),
						],
						{},
						{ semantic: 'table' },
					),
				];
			}
			case 'link': {
				const href = safeUrl(
					token.autolink
						? token.href
						: decodeHTMLAttribute(token.href),
				);
				const children = token.autolink
					? [text(token.text)]
					: sequence(token.tokens);
				return href === undefined
					? children
					: [
							element('a', children, {
								href,
								...(token.title
									? { title: decodeHTMLStrict(token.title) }
									: {}),
							}),
						];
			}
			case 'image': {
				const src = safeUrl(decodeHTMLAttribute(token.href), 'image');
				const alt = plainText(
					token.tokens ?? [
						{ type: 'text', raw: token.text, text: token.text },
					],
				);
				return src === undefined
					? [text(alt)]
					: [
							element('img', [], {
								src,
								alt,
								loading: 'lazy',
								...(token.title
									? { title: decodeHTMLStrict(token.title) }
									: {}),
							}),
						];
			}
			default:
				return [text(input.raw)];
		}
	}

	const pending = [
		...sequence(tokens.filter((token) => token.type !== 'footnotes')),
		...tokens
			.filter((token) => token.type === 'footnotes')
			.flatMap((token) => footnotes(token as Footnotes)),
	];
	if (!hasRawHtml) return pending as MarkdownNode[];
	// Parse and sanitize the complete mixed tree once. Generated attributes are
	// restored only through unpredictable per-render markers, never raw attributes.
	const fragment = sanitizedHtmlFragment(
		pending.map(serialize).join(''),
		placeholder,
	);
	return Array.from(fragment.childNodes).flatMap(fromDom);
}
