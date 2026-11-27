import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

const window = new JSDOM('').window;
const purifier = createDOMPurify(window);

/** Keep relative destinations intact; never allow executable or embedded-data URLs. */
export function safeUrl(value: string, kind: 'link' | 'image' = 'link') {
	const scheme = /^([a-z][a-z\d+.-]*):/i
		.exec(value.replace(/[\s\u0000-\u001f\u007f-\u009f]/g, ''))?.[1]
		?.toLowerCase();
	const allowed =
		kind === 'image'
			? ['http', 'https']
			: ['http', 'https', 'mailto', 'tel'];
	return !scheme || allowed.includes(scheme) ? value : undefined;
}

// An explicit allowlist also excludes Alpine directives, styles, embedded documents,
// forms, and data attributes that could impersonate our own interactive components.
const tags = [
	'a',
	'abbr',
	'b',
	'blockquote',
	'br',
	'caption',
	'code',
	'dd',
	'del',
	'details',
	'div',
	'dl',
	'dt',
	'em',
	'figcaption',
	'figure',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'hr',
	'i',
	'img',
	'kbd',
	'li',
	'mark',
	'ol',
	'p',
	'picture',
	'pre',
	'q',
	'rp',
	'rt',
	'ruby',
	's',
	'samp',
	'small',
	'span',
	'strong',
	'sub',
	'summary',
	'sup',
	'table',
	'tbody',
	'td',
	'tfoot',
	'th',
	'thead',
	'tr',
	'ul',
	'var',
	'wbr',
];
const attributes = [
	'alt',
	'align',
	'colspan',
	'height',
	'href',
	'id',
	'open',
	'rowspan',
	'scope',
	'src',
	'start',
	'title',
	'width',
];

purifier.addHook('uponSanitizeAttribute', (_node, attribute) => {
	if (attribute.attrName === 'href' || attribute.attrName === 'src') {
		attribute.keepAttr =
			safeUrl(
				attribute.attrValue,
				attribute.attrName === 'src' ? 'image' : 'link',
			) !== undefined;
	}
	if (
		attribute.attrName === 'id' &&
		attribute.attrValue.startsWith('readme-fn')
	) {
		attribute.keepAttr = false;
	}
});

/** The optional attribute belongs only to temporary, per-render token placeholders. */
export function sanitizedHtmlFragment(
	html: string,
	placeholderAttribute?: string,
) {
	return purifier.sanitize(html, {
		ALLOWED_TAGS: tags,
		ALLOWED_ATTR: attributes,
		ADD_ATTR: placeholderAttribute ? [placeholderAttribute] : [],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
		RETURN_DOM_FRAGMENT: true,
	});
}

export function sanitizedHighlight(html: string) {
	return purifier.sanitize(html, {
		ALLOWED_TAGS: ['span'],
		ALLOWED_ATTR: ['class'],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
	});
}
