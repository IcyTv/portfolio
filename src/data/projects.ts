import { Octokit } from 'octokit';
import { paginateGraphQL } from '@octokit/plugin-paginate-graphql';

type GitHubResponse = Awaited<ReturnType<Octokit['request']>>;

const devGlobal = globalThis as typeof globalThis & {
	__portfolioGitHubResponses?: Map<string, GitHubResponse>;
};

// Unsupported request options bypass caching rather than risk reusing a response.
function requestCacheKey(
	value: unknown,
	seen = new Set<object>(),
): string | undefined {
	if (value === undefined) return 'undefined';
	if (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean'
	) {
		return JSON.stringify(value);
	}
	if (typeof value === 'number' && Number.isFinite(value))
		return String(value);
	if (typeof value !== 'object' || seen.has(value)) return undefined;
	if (
		!Array.isArray(value) &&
		Object.getPrototypeOf(value) !== Object.prototype
	) {
		return undefined;
	}

	seen.add(value);
	const entries = Array.isArray(value)
		? value.map((item) => requestCacheKey(item, seen))
		: Object.keys(value)
				.sort()
				.map((key) => {
					const encoded = requestCacheKey(
						(value as Record<string, unknown>)[key],
						seen,
					);
					return encoded === undefined
						? undefined
						: `${JSON.stringify(key)}:${encoded}`;
				});
	seen.delete(value);
	if (entries.some((entry) => entry === undefined)) return undefined;
	return Array.isArray(value)
		? `[${entries.join(',')}]`
		: `{${entries.join(',')}}`;
}

function cacheDevelopmentResponses(octokit: Octokit, token: string): void {
	if (!import.meta.env.DEV) return;

	const cache = (devGlobal.__portfolioGitHubResponses ??= new Map());
	octokit.hook.wrap('request', async (request, options) => {
		const query = options.query;
		// Be conservative: never cache mutations or unknown operation types.
		const operation =
			typeof query === 'string'
				? query.replace(/#[^\n]*/g, '').trim()
				: '';
		if (
			!/^(query\b|\{)/.test(operation) ||
			/\bmutation\b/.test(operation)
		) {
			return request(options);
		}

		// Octokit's internal hook is per-client infrastructure, not a request input.
		const { hook: _hook, ...requestOptions } = options.request ?? {};
		const key = requestCacheKey({
			token,
			...options,
			request: requestOptions,
		});
		if (key === undefined) return request(options);
		const cached = cache.get(key);
		if (cached) return structuredClone(cached);

		const response = await request(options);
		// GraphQL errors can arrive in an HTTP 200 response.
		if (
			response.status >= 200 &&
			response.status < 300 &&
			!response.data?.errors
		) {
			cache.set(key, structuredClone(response));
		}
		return response;
	});
}

type ReturnValue = {
	name: string;
	description: string;
	url: string;
	createdAt: string;
	forkCount: number;
	stargazerCount: number;
	languages?: {
		edges: {
			size: number;
			node: {
				name: string;
				color: string;
			};
		}[];
	};
	flakeFile?: {
		byteSize: number;
	};
};

export interface FeaturedProject extends Omit<
	ReturnValue,
	'flakeFile' | 'languages'
> {
	languages: {
		name: string;
		color: string;
	}[];
}

export async function getFeaturedProjects(): Promise<FeaturedProject[]> {
	type FullReturn = {
		viewer: {
			pinnedItems: {
				nodes: ReturnValue[];
			};
		};
	};

	const token = import.meta.env.GITHUB_TOKEN;
	if (!token) {
		throw new Error('GITHUB_TOKEN is not set');
	}

	const octokit = new Octokit({ auth: token });
	cacheDevelopmentResponses(octokit, token);

	const projects = await octokit.graphql<FullReturn>(`
		query {
			viewer {
				pinnedItems(first: 6, types: REPOSITORY) {
					nodes {
						... on Repository {
							name
							description
							url
							createdAt
							forkCount
							stargazerCount
							languages(first: 3, orderBy: { field: SIZE, direction: DESC }) {
								edges {
									size
									node {
										name
										color
									}
								}
							}
							flakeFile: object(expression: "HEAD:flake.nix") {
								... on Blob {
									byteSize
								}
							}
						}
					}
				}
			}
		}
	`);

	const transformedProjects = projects.viewer.pinnedItems.nodes.map(
		(repo) => {
			// This filters out projects, where the extent of nix usage is, setting up a flake.nix file.
			const displayLanguages = repo
				.languages!.edges.filter((edge) => {
					if (edge.node.name !== 'Nix') return true;

					return (
						repo.flakeFile && edge.size > repo.flakeFile.byteSize
					);
				})
				.slice(0, 3)
				.map((edge) => ({ ...edge.node }));

			const { languages, flakeFile, ...project } = repo;

			return {
				...project,
				languages: displayLanguages,
			} as FeaturedProject;
		},
	);

	return transformedProjects;
}

export interface Project {
	name: string;

	description?: string;
	readme?: string;
	url: string;
}

export async function getProjects(): Promise<Project[]> {
	type Response = {
		viewer: {
			repositories: {
				nodes: {
					name: string;
					description: string;
					url: string;
					createdAt: string;
					forkCount: number;
					stargazerCount: number;

					readme?: {
						text?: string;
					};
				}[];
			};
		};
	};

	const token = import.meta.env.GITHUB_TOKEN;
	if (!token) {
		throw new Error('GITHUB_TOKEN is not set');
	}

	const PageOctokit = Octokit.plugin(paginateGraphQL);
	const octokit = new PageOctokit({ auth: token });
	cacheDevelopmentResponses(octokit, token);

	const repoIterator = octokit.graphql.paginate.iterator<Response>(
		`query paginate($cursor: String) {
			viewer {
				repositories(first: 10, after: $cursor, visibility: PUBLIC, orderBy: { field: UPDATED_AT, direction: DESC }) {
					nodes {
						... on Repository {
							name
							description
							url
							createdAt
							forkCount
							stargazerCount

							readme: object(expression: "HEAD:README.md") {
								... on Blob {
									text
								}
							}
						}
					}
					pageInfo {
						hasNextPage
						endCursor
					}
				}
			}
		}`,
	);

	const projects: Project[] = [];

	for await (const page of repoIterator) {
		const repos = page.viewer.repositories;

		for (const node of repos.nodes) {
			projects.push({
				name: node.name,
				description: node.description,
				readme: node.readme?.text,
				url: node.url,
			});
		}
	}

	// console.log(response);

	return projects;
}
