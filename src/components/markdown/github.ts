/**
 * Extension seam only. GitHub references and hosted-media embeds deliberately
 * remain ordinary Markdown text, links, or images until repository context is added.
 */
export interface GitHubContext {
	owner: string;
	repository: string;
}

export function resolveGitHubReference(
	_reference: string,
	_context: GitHubContext,
): string | undefined {
	return undefined;
}

export function resolveGitHubMedia(_url: string): string | undefined {
	return undefined;
}
