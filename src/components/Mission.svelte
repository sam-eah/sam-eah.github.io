<script lang="ts">
  import type { Snippet } from 'svelte';

  /** Undated work done within a mission, shown in its expandable details. */
  interface Project {
    position: string;
    description?: string;
    tasks?: string[];
    stack?: string;
    teamSize?: string;
  }

  let {
    position,
    company = '',
    location = '',
    dates = '',
    description = '',
    tasks = [],
    stack = '',
    teamSize = '',
    projects = [],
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
    projects?: Project[];
    children?: Snippet;
  } = $props();

  // Start, end and length of the mission, drawn by the career timeline (see .career in cv.astro).
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const span = $derived.by(() => {
    const m = dates.toUpperCase().match(/([A-Z]{3})\s+(\d{4})\s*[–-]\s*([A-Z]{3})\s+(\d{4})/);
    if (!m) return null;
    const label = (mon: string, y: string) => `${mon[0]}${mon.slice(1).toLowerCase()} ${y}`;
    // month indices (year * 12 + month), both months included
    const from = +m[2] * 12 + MONTHS.indexOf(m[1]);
    const to = +m[4] * 12 + MONTHS.indexOf(m[3]);
    return { start: label(m[1], m[2]), end: label(m[3], m[4]), months: to - from + 1, from, to };
  });

  const split = (list = '') =>
    list
      .split(/[·,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  const techs = $derived(split(stack));
</script>

<div class="mission" style={span ? `--months: ${span.months}` : undefined} data-from={span?.from} data-to={span?.to} data-location={location.toLowerCase() || undefined}>
<details class="box">
  <summary>
    {#if span}
      <span class="mission-span"><span class="end">{span.end}</span><span class="start">{span.start}</span></span>
    {/if}
    <span class="min-w-0 flex-1">
      <span class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span class="text-[17px] font-semibold text-ink">{position}</span>
      </span>
      {#if company || location}
        <span class="mt-0.5 block text-sm text-muted">
          {#if company}<span class="font-medium text-teal">{company}</span>{/if}
          {#if company && location}<span aria-hidden="true"> · </span>{/if}
          {location}
          {#if span}<span class="sub-dates font-mono text-[12px] text-dim"> · {span.start} – {span.end}</span>{/if}
        </span>
      {/if}
    </span>
    <!-- "See more" toggle: a plus that turns into a minus when expanded -->
    <span class="more" title="See more" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round">
        <path d="M5 12h14" />
        <path class="vertical" d="M12 5v14" />
      </svg>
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

      {#each projects as project}
        <section class="project">
          <h4 class="text-[15.5px] font-semibold text-ink">{project.position}</h4>
          {#if project.description}<p class="leading-relaxed">{project.description}</p>{/if}
          {#if project.tasks?.length}
            <ul class="tasks">
              {#each project.tasks as task}<li>{task}</li>{/each}
            </ul>
          {/if}
          {#if project.stack || project.teamSize}
            <div class="flex flex-wrap gap-1.5">
              {#if project.teamSize}<span class="chip text-[12px]!"><b>Team</b>{project.teamSize}</span>{/if}
              {#each split(project.stack) as tech}<span class="chip py-0.5! text-[12px]!">{tech}</span>{/each}
            </div>
          {/if}
        </section>
      {/each}

    </div>
  </div>
</details>

<!-- Sub-missions stay visible whether or not the parent is expanded. -->
{#if children}
  <div class="nested">{@render children()}</div>
{/if}
</div>

<style>
  summary {
    display: flex;
    gap: 0.85rem;
    align-items: flex-start;
    padding: 0.55rem 0;
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  /* Only displayed by the career timeline, for top-level missions. */
  .mission-span {
    display: none;
  }

  .more {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    margin-top: 0.05rem;
    border-radius: 999px;
    color: rgb(var(--teal));
    background: rgb(var(--teal) / 0.1);
    transition:
      background 0.2s,
      rotate 0.3s;
  }
  summary:hover .more,
  summary:focus-visible .more {
    background: rgb(var(--teal) / 0.2);
  }
  .vertical {
    transform-origin: center;
    transition: scale 0.25s;
  }
  .box[open] .more {
    rotate: 180deg;
  }
  .box[open] .vertical {
    scale: 1 0;
  }

  /* Smooth open/close where supported */
  .box::details-content {
    block-size: 0;
    overflow: clip;
    transition:
      block-size 0.35s cubic-bezier(0.2, 0.8, 0.2, 1),
      content-visibility 0.35s allow-discrete;
  }
  .box[open]::details-content {
    block-size: auto;
  }
  :global(:root) {
    interpolate-size: allow-keywords;
  }

  .inner {
    display: grid;
    gap: 1rem;
    padding: 0.35rem 2.45rem 1rem 0;
    color: rgb(var(--text));
    font-size: 15px;
  }
  @media (max-width: 640px) {
    .inner {
      padding-right: 0;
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

  .project {
    display: grid;
    gap: 0.6rem;
    padding-top: 1rem;
    border-top: 1px dashed rgb(var(--border-strong));
  }

  .nested {
    display: grid;
    gap: 0.5rem;
    margin: 0.5rem 0 0 1.75rem;
    padding-left: 1rem;
    border-left: 1px dashed rgb(var(--border-strong));
  }
  @media (max-width: 640px) {
    .nested {
      margin-left: 0.75rem;
    }
  }
</style>
