<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    position,
    company = '',
    location = '',
    dates = '',
    description = '',
    tasks = [],
    stack = '',
    teamSize = '',
    children,
  }: {
    position: string;
    company?: string;
    location?: string;
    dates?: string;
    description?: string;
    tasks?: string[];
    stack?: string;
    teamSize?: string;
    children?: Snippet;
  } = $props();

  const techs = $derived(
    stack
      .split(/[·,]/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
</script>

<details class="mission">
  <summary>
    <span class="chevron" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
    <span class="min-w-0 flex-1">
      <span class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span class="text-[17px] font-semibold text-ink">{position}</span>
        {#if dates}<span class="font-mono text-[12px] text-dim">{dates}</span>{/if}
      </span>
      {#if company || location}
        <span class="mt-0.5 block text-sm text-muted">
          {#if company}<span class="font-medium text-teal">{company}</span>{/if}
          {#if company && location}<span aria-hidden="true"> · </span>{/if}
          {location}
        </span>
      {/if}
    </span>
  </summary>

  <div class="body">
    <div class="inner">
      {#if description}<p class="leading-relaxed">{description}</p>{/if}

      {#if tasks.length}
        <ul class="tasks">
          {#each tasks as task}<li>{task}</li>{/each}
        </ul>
      {/if}

      {#if techs.length || teamSize}
        <div class="flex flex-wrap gap-1.5">
          {#if teamSize}<span class="chip text-[12px]!"><b>Team</b>{teamSize}</span>{/if}
          {#each techs as tech}<span class="chip py-0.5! text-[12px]!">{tech}</span>{/each}
        </div>
      {/if}

      {#if children}
        <div class="nested">{@render children()}</div>
      {/if}
    </div>
  </div>
</details>

<style>
  .mission {
    border-radius: 16px;
    border: 1px solid rgb(var(--border));
    background: rgb(var(--panel));
    transition: border-color 0.2s;
  }
  .mission:hover,
  .mission[open] {
    border-color: rgb(var(--border-strong));
  }

  summary {
    display: flex;
    gap: 0.85rem;
    align-items: flex-start;
    padding: 1rem 1.15rem;
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }

  .chevron {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    margin-top: 0.1rem;
    border-radius: 999px;
    color: rgb(var(--teal));
    background: rgb(var(--teal) / 0.1);
    transition: rotate 0.25s;
  }
  .mission[open] > summary .chevron {
    rotate: 180deg;
  }

  /* Smooth open/close where supported */
  .mission::details-content {
    block-size: 0;
    overflow: clip;
    transition:
      block-size 0.35s cubic-bezier(0.2, 0.8, 0.2, 1),
      content-visibility 0.35s allow-discrete;
  }
  .mission[open]::details-content {
    block-size: auto;
  }
  :global(:root) {
    interpolate-size: allow-keywords;
  }

  .inner {
    display: grid;
    gap: 1rem;
    padding: 0 1.15rem 1.15rem 3.5rem;
    color: rgb(var(--text));
    font-size: 15px;
  }
  @media (max-width: 640px) {
    .inner {
      padding-left: 1.15rem;
    }
  }

  .tasks {
    display: grid;
    gap: 0.4rem;
  }
  .tasks li {
    position: relative;
    padding-left: 1.1rem;
    line-height: 1.55;
  }
  .tasks li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.6em;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--grad);
  }

  .nested {
    display: grid;
    gap: 0.75rem;
    margin-top: 0.25rem;
  }
</style>
