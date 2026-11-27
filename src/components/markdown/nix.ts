import type { Language, LanguageFn, Mode } from 'highlight.js';
import upstreamNix from 'highlight.js/lib/languages/nix';

export function fixNixAttributes(language: Language): Language {
	const attributes = language.contains.find(
		(mode): mode is Mode & { beforeMatch: RegExp; begin: RegExp } =>
			mode.returnBegin === true &&
			'beforeMatch' in mode &&
			mode.beforeMatch instanceof RegExp &&
			mode.begin instanceof RegExp &&
			mode.contains?.some(
				(child) => child !== 'self' && child.scope === 'attr',
			) === true,
	);
	// Keep upstream highlighting if a future grammar no longer needs this fix.
	if (!attributes) return language;

	// beforeMatch creates a zero-width wrapper at an unindented line start.
	// Highlight.js's zero-width safety guard then emits the first letter unstyled.
	// Keep the upstream qualifier, but check it without creating that wrapper.
	attributes.begin = new RegExp(
		`(?<=${attributes.beforeMatch.source})${attributes.begin.source}`,
	);
	delete (attributes as Mode & { beforeMatch?: RegExp }).beforeMatch;
	return language;
}

const nix: LanguageFn = (hljs) => fixNixAttributes(upstreamNix(hljs));

export default nix;
