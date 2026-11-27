<script lang="ts">
	let { text }: { text: string } = $props();
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<noscript>
	<style>
		button {
			display: none !important;
		}
	</style>
</noscript>

<button
	class="nb-btn nb-btn-sm nb-btn-icon"
	type="button"
	aria-label="Copy Code"
	onclick={copy}
>
	<span
		aria-hidden="true"
		class:icon-[withicons-brutal--copy]={!copied}
		class:icon-[withicons-brutal--check]={copied}
	></span>
</button>
