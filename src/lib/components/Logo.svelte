<script lang="ts">
	let { size = 32 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
	<rect width="32" height="32" rx="8" fill="#7a3fd1" />
	<path d="M7 22c3 0 3.5-12 6.500-12s3 12 6 12S22.500 10 26 10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" />
</svg>
