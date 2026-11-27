import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';

const projects = defineCollection({
	loader: glob({
		pattern: '*.mdx',
		base: './src/content/projects',
		generateId: ({ entry }) => entry.slice(0, -'.mdx'.length),
	}),
});

export const collections = { projects };
