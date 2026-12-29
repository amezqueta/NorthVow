<script lang="ts">
	import '#lib/components/pages/pages.css';
	import EntryEditor from '#lib/components/pages/EntryEditor.svelte';
</script>

<div class="page">
	<div class="page-head">
		<h1>Rules</h1>
		<p>What is followed across the whole project. Write only what is not visible in the code. The title goes to AGENTS.md; the reason stays here.</p>
	</div>

	<EntryEditor
		kind="rules" titleLabel="Rule" titleHint="Do not add dependencies without asking" addLabel="Add rule"
		empty="There are no rules. Start with what would bother you most to have to correct."
	/>
</div>