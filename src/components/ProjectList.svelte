<script lang="ts">
	import type { Project } from '@/data/projects';
	import ProjectCard from '@/components/ProjectCard.svelte';
	import Fuse from 'fuse.js';

	// export let projects: Project[];

	let { projects }: { projects: Project[] } = $props();

	let query = $state('');
	let hidden = $state(true);
	let input = $state<HTMLInputElement>();

	$effect(() => {
		hidden = false;
	});

	const fuse = $derived(
		new Fuse(projects, {
			keys: ['name', 'description', 'readme'],
			useExtendedSearch: true,
		}),
	);

	const filteredProjects = $derived(fuse.search(query));

	function handleKeydown(event: KeyboardEvent) {
		const { key, ctrlKey } = event;

		if (key === 'k' && ctrlKey && document.activeElement !== input) {
			event.preventDefault();
			input?.focus();
		}
	}
</script>

<svelte:window on:keydown={handleKeydown} />

<div class="flex flex-col p-8 gap-2">
	<div class="nb-field">
		{#if !hidden}
			<!-- TODO: Show skeleton -->
			<label
				class="nb-input nb-input-lg flex! items-center gap-3 cursor-text focus-within:outline-nb-primary flex-nowrap"
			>
				<span
					class="icon-[withicons-brutal--search] size-5 shrink-0"
					aria-hidden="true"
				></span>

				<input
					type="search"
					name="search"
					placeholder="Search projects..."
					aria-label="Search"
					class="min-w-0 w-full grow bg-transparent border-0 outline-none!"
					bind:this={input}
					bind:value={query}
				/>

				<kbd class="nb-kbd nb-kbd-sm nb-kbd-static">Ctrl+K</kbd>
			</label>
		{:else}
			<noscript>
				<div class="nb-alert">
					<span
						class="nb-alert-icon icon-[withicons-brutal--search-x]"
						aria-hidden="true"
					></span>
					<div>
						<p class="nb-alert-title">Search disabled</p>
						<p class="nb-alert-body">
							Turn on JavaScript for this website to enable
							searching
						</p>
					</div>
				</div>
			</noscript>
		{/if}
	</div>

	<ul class="nb-list">
		{#each filteredProjects as result}
			<ProjectCard project={result.item} />
		{/each}
	</ul>
</div>
