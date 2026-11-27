<script lang="ts">
	import type { Project } from '@/data/projects';

	export let project: Project;
</script>

<li class="nb-list-item relative">
	<div class="flex flex-row w-full gap-3">
		<h2 class="font-bold grow">
			<a
				href={`/projects/${project.name}`}
				class="after:absolute after:inset-0"
			>
				{project.name}
			</a>
		</h2>

		<p class="font-thin text-sm">{project.description}</p>

		<a
			class="nb-btn nb-btn-icon"
			href={project.url}
			aria-label="Go to GitHub"
			target="_blank"
			rel="noopener noreferrer"
		>
			<span class="icon-[simple-icons--github]" aria-hidden="true"></span>
		</a>
	</div>
</li>
