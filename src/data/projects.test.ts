import { afterEach, expect, test } from 'bun:test';

const originalFetch = globalThis.fetch;
const cacheGlobal = globalThis as typeof globalThis & {
	__portfolioGitHubResponses?: Map<string, unknown>;
};

afterEach(() => {
	globalThis.fetch = originalFetch;
	cacheGlobal.__portfolioGitHubResponses?.clear();
});

let moduleId = 0;
async function loadProjects(dev = true, token = 'test-token') {
	const build = await Bun.build({
		entrypoints: [import.meta.dir + '/projects.ts'],
		target: 'bun',
		define: {
			'import.meta.env.DEV': JSON.stringify(dev),
			'import.meta.env.GITHUB_TOKEN': JSON.stringify(token),
		},
	});
	if (!build.success) throw new Error(build.logs.join('\n'));
	const source = await build.outputs[0]!.text();
	return import(
		`data:text/javascript;base64,${Buffer.from(source + `\n// ${moduleId++}`).toString('base64')}`
	) as Promise<typeof import('./projects')>;
}

function fakeGitHub(
	handler: (body: {
		query: string;
		variables?: { cursor?: string };
	}) => unknown,
) {
	let calls = 0;
	globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
		calls++;
		const result = handler(JSON.parse(String(init?.body)));
		if (result instanceof Response) return result;
		return new Response(JSON.stringify(result), {
			headers: { 'content-type': 'application/json' },
		});
	}) as typeof fetch;
	return () => calls;
}

function featuredResponse() {
	return {
		data: {
			viewer: {
				pinnedItems: {
					nodes: [
						{
							name: 'example',
							description: 'Example',
							url: 'https://example.com',
							createdAt: '2026-01-01',
							forkCount: 0,
							stargazerCount: 1,
							languages: {
								edges: [
									{
										size: 20,
										node: { name: 'Nix', color: '#fff' },
									},
									{
										size: 100,
										node: {
											name: 'TypeScript',
											color: '#000',
										},
									},
								],
							},
							flakeFile: { byteSize: 30 },
						},
					],
				},
			},
		},
	};
}

test('dev cache survives module reload, isolates tokens, and keeps featured responses intact', async () => {
	const calls = fakeGitHub(featuredResponse);
	const first = await loadProjects();
	const result = await first.getFeaturedProjects();
	expect(result[0]!.languages).toEqual([
		{ name: 'TypeScript', color: '#000' },
	]);
	expect(result[0]).not.toHaveProperty('flakeFile');
	result[0]!.languages[0]!.name = 'changed';
	const reloaded = await loadProjects();
	expect((await reloaded.getFeaturedProjects())[0]!.languages[0]!.name).toBe(
		'TypeScript',
	);
	expect(calls()).toBe(1);
	await (await loadProjects(true, 'different-token')).getFeaturedProjects();
	expect(calls()).toBe(2);
});

test('production makes every request', async () => {
	const calls = fakeGitHub(featuredResponse);
	const projects = await loadProjects(false);
	await projects.getFeaturedProjects();
	await projects.getFeaturedProjects();
	expect(calls()).toBe(2);
});

test('GraphQL failures are retried, not cached', async () => {
	let fail = true;
	const calls = fakeGitHub(() =>
		fail ? { errors: [{ message: 'failed' }] } : featuredResponse(),
	);
	const projects = await loadProjects();
	await expect(projects.getFeaturedProjects()).rejects.toThrow();
	fail = false;
	await projects.getFeaturedProjects();
	await projects.getFeaturedProjects();
	expect(calls()).toBe(2);
});

test('HTTP failures are not cached', async () => {
	let failure = true;
	const calls = fakeGitHub(() => {
		if (failure) return new Response('bad request', { status: 400 });
		return featuredResponse();
	});
	const projects = await loadProjects();
	await expect(projects.getFeaturedProjects()).rejects.toThrow();
	failure = false;
	await projects.getFeaturedProjects();
	await projects.getFeaturedProjects();
	expect(calls()).toBe(2);
	const successfulCalls = calls();
	await projects.getFeaturedProjects();
	expect(calls()).toBe(successfulCalls);
});

test('paginated requests cache each cursor and replay existing logging', async () => {
	const cursors: (string | undefined)[] = [];
	const calls = fakeGitHub(({ query, variables }) => {
		if (query.includes('pinnedItems')) return featuredResponse();
		cursors.push(variables?.cursor);
		return {
			data: {
				viewer: {
					repositories: {
						nodes: [
							{ name: variables?.cursor ? 'second' : 'first' },
						],
						pageInfo: {
							hasNextPage: !variables?.cursor,
							endCursor: variables?.cursor ? 'end' : 'next',
						},
					},
				},
			},
		};
	});
	const projects = await loadProjects();
	const messages: unknown[][] = [];
	const originalLog = console.log;
	console.log = (...args) => {
		messages.push(args);
	};
	try {
		expect(await projects.getProjects()).toEqual([]);
		expect(await projects.getProjects()).toEqual([]);
		await projects.getFeaturedProjects();
	} finally {
		console.log = originalLog;
	}
	expect(calls()).toBe(3);
	expect(cursors).toEqual([undefined, 'next']);
	expect(messages).toEqual([
		['1 repos found'],
		['  Repo', 'first'],
		['1 repos found'],
		['  Repo', 'second'],
		['1 repos found'],
		['  Repo', 'first'],
		['1 repos found'],
		['  Repo', 'second'],
	]);
});
