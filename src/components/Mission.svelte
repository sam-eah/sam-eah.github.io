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
<button type="button" class="head" aria-haspopup="dialog">
    {#if span}
      <span class="mission-span"><span class="end">{span.end}</span><span class="start">{span.start}</span></span>
    {/if}
    <span class="min-w-0 flex-1">
      <span class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span class="title text-[17px] font-bold">{position}</span>
      </span>
      {#if company || location}
        <span class="mt-0.5 block text-sm text-muted">
          {#if company}<span class="font-medium text-accent">{company}</span>{/if}
          {#if company && location}<span aria-hidden="true"> · </span>{/if}
          {location}
          {#if span}<span class="sub-dates font-mono text-[12px] text-muted"> · {span.start} – {span.end}</span>{/if}
        </span>
      {/if}
    </span>
</button>

<!-- Opened by the script of cv.astro -->
<dialog class="modal" aria-label="{position}{company ? `, ${company}` : ''}">
  <div class="modal-head">
    <div class="min-w-0 flex-1">
      <h3 class="text-xl font-bold leading-tight text-ink">{position}</h3>
      <p class="mt-1 text-sm text-muted">
        {#if company}<span class="font-medium text-accent">{company}</span>{/if}
        {#if company && location}<span aria-hidden="true"> · </span>{/if}
        {location}
        {#if span}<span class="font-mono text-[12.5px]"> · {span.start} – {span.end}</span>{/if}
      </p>
    </div>
    <button type="button" class="icon-btn self-start" data-close aria-label="Close">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
    </button>
  </div>
  <div class="modal-body">
    <div class="inner">
      {#if description}<p class="leading-relaxed">{description}</p>{/if}

      {#if tasks.length}
        <ul class="tasks">
          {#each tasks as task}<li>{task}</li>{/each}
        </ul>
      {/if}

      {#if techs.length || teamSize}
        <div class="flex flex-wrap gap-1.5">
          {#if teamSize}<span class="tag"><b>Team</b>{teamSize}</span>{/if}
          {#each techs as tech}<span class="tag">{tech}</span>{/each}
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
              {#if project.teamSize}<span class="tag"><b>Team</b>{project.teamSize}</span>{/if}
              {#each split(project.stack) as tech}<span class="tag">{tech}</span>{/each}
            </div>
          {/if}
        </section>
      {/each}

    </div>
  </div>
</dialog>

<!-- Sub-missions have their own dialog. -->
{#if children}
  <div class="nested">{@render children()}</div>
{/if}
</div>

<style>
  .head {
    display: flex;
    width: 100%;
    gap: 0.85rem;
    align-items: flex-start;
    padding: 0.55rem 0;
    text-align: left;
  }
  /* Only displayed by the career timeline, for top-level missions. */
  .mission-span {
    display: none;
  }

  /* like .link: the underline says it opens */
  .title {
    color: rgb(var(--ink));
    text-decoration: underline;
    text-decoration-color: rgb(var(--border-strong));
    text-decoration-thickness: 1px;
    text-underline-offset: 4px;
    transition: color 0.15s, text-decoration-color 0.15s;
  }
  .head:hover .title,
  .head:focus-visible .title {
    color: rgb(var(--accent));
    text-decoration-color: currentColor;
  }

  .inner {
    display: grid;
    gap: 1rem;
    color: rgb(var(--text));
    font-size: 15px;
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
    background: rgb(var(--accent));
  }

  .project {
    display: grid;
    gap: 0.6rem;
    padding-top: 1rem;
    border-top: 1px solid rgb(var(--border-strong));
  }

  .nested {
    display: grid;
    gap: 0.5rem;
    margin: 0.5rem 0 0 1.75rem;
    padding-left: 1rem;
    border-left: 1px solid rgb(var(--border-strong));
  }
  @media (max-width: 640px) {
    .nested {
      margin-left: 0.75rem;
    }
  }
</style>
