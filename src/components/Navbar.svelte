<script lang="ts">
	let { pathname }: { pathname: string } = $props();

	let open = $state(false);

	const links = [
		{ href: '/', label: 'Home' },
		{ href: '/projects', label: 'Projects' },
		{ href: '/contact', label: 'Contact' },
	];
</script>

<nav class="nb-navbar" aria-label="Main navigation">
	<a href="/" class="nb-navbar-brand">IcyTv</a>
	<button
		class="nb-navbar-toggle"
		type="button"
		aria-label="Toggle navigation"
		aria-controls="navbar-collapse"
		aria-expanded={open}
		onclick={() => (open = !open)}
	>
		<span
			aria-hidden="true"
			class="icon-[withicons-brutal--align-justify] size-6"
		></span>
	</button>
	<div class="nb-navbar-collapse" class:is-open={open} id="navbar-collapse">
		<ul class="nb-navbar-nav">
			{#each links as { href, label }}
				<li>
					<a {href} aria-current={pathname === href ? 'page' : undefined}
						>{label}</a
					>
				</li>
			{/each}
		</ul>

		<div class="nb-navbar-actions">
			<button
				class="nb-btn nb-btn-sm nb-btn-icon"
				type="button"
				onclick={() => window.toggleTheme()}
			>
				<span
					aria-label="Toggle theme"
					class="icon-[withicons-brutal--moon]"
				></span>
			</button>
			<a
				class="nb-btn nb-btn-sm nb-btn-icon"
				href="https://github.com/IcyTv/portfolio"
				rel="noopener noreferrer"
				target="_blank"
			>
				<span
					aria-label="Go to this website's source code"
					class="icon-[simple-icons--github]"
				></span>
			</a>
		</div>
	</div>
</nav>
