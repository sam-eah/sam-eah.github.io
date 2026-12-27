<script lang="ts">
  import { onMount } from 'svelte';

  interface Heading {
    depth: number;
    slug: string;
    text: string;
  }

  let { headings = [] }: { headings: Heading[] } = $props();

  let active = $state('');

  // Small screens: once the reader has started scrolling, a floating pill shows
  // the current section and opens the full list in a sheet.
  let sheet: HTMLDialogElement;
  let pastToc = $state(false);
  const current = $derived(headings.find((h) => h.slug === active)?.text ?? 'Contents');

  const openSheet = () => {
    sheet.showModal();
    // bring the current section into view inside the sheet
    sheet.querySelector('a.active')?.scrollIntoView({ block: 'center' });
  };
  const closeSheet = () => sheet.close();

  // Smoothly scroll to a section (instant when the reader prefers less motion),
  // leaving room for the sticky header, and keep the hash in the URL.
  const goTo = (event: MouseEvent, slug: string) => {
    const target = document.getElementById(slug);
    if (!target) return;
    event.preventDefault();
    if (sheet?.open) sheet.close();
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;
    const rect = target.getBoundingClientRect();
    const top = rect.top + window.scrollY - (rect.top > 0 ? 24 : header + 16);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // wait a frame so the dialog has released the page before scrolling it
    requestAnimationFrame(() => window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' }));
    history.replaceState(history.state, '', '#' + slug);
  };
  // a tap on the backdrop (the dialog itself, outside its panel) closes it
  const onSheetClick = (event: MouseEvent) => {
    if (event.target === sheet) closeSheet();
  };

  // Highlight the last heading that has scrolled past the top of the viewport.
  onMount(() => {
    const targets = headings
      .map((h) => document.getElementById(h.slug))
      .filter((el): el is HTMLElement => el !== null);

    const update = () => {
      const offset = 120;
      let current = '';
      for (const el of targets) {
        if (el.getBoundingClientRect().top - offset <= 0) current = el.id;
        else break;
      }
      active = current;
      pastToc = window.scrollY > window.innerHeight / 2;
    };

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  });
</script>

<nav class="toc" aria-label="Table of contents">
  <p class="toc-head">On this page</p>

  <ul>
    {#each headings as heading (heading.slug)}
      <li>
        <a
          href="#{heading.slug}"
          class:sub={heading.depth > 2}
          class:active={active === heading.slug}
          aria-current={active === heading.slug ? 'location' : undefined}
          onclick={(event) => goTo(event, heading.slug)}
        >
          {heading.text}
        </a>
      </li>
    {/each}
  </ul>
</nav>

<!-- Small screens: reachable from anywhere in the article -->
<button
  type="button"
  class="toc-pill"
  class:shown={pastToc}
  tabindex={pastToc ? 0 : -1}
  aria-haspopup="dialog"
  aria-label="Table of contents, current section: {current}"
  onclick={openSheet}
>
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </svg>
  <span class="current">{current}</span>
</button>

<dialog class="toc-sheet" bind:this={sheet} aria-label="Table of contents" onclick={onSheetClick}>
  <div class="panel">
    <div class="sheet-head">
      <span>On this page</span>
      <button type="button" class="close" aria-label="Close" onclick={closeSheet}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
    <ul>
      {#each headings as heading (heading.slug)}
        <li>
          <a
            href="#{heading.slug}"
            class:sub={heading.depth > 2}
            class:active={active === heading.slug}
            aria-current={active === heading.slug ? 'location' : undefined}
            onclick={(event) => goTo(event, heading.slug)}
          >
            {heading.text}
          </a>
        </li>
      {/each}
    </ul>
  </div>
</dialog>

<style>
  .toc {
    position: sticky;
    top: calc(var(--header-h) + 24px);
    max-height: calc(100dvh - var(--header-h) - 48px);
    transition: top 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
    overflow-y: auto;
    scrollbar-width: thin;
  }

  :global(html.header-hidden) .toc {
    top: 24px;
  }

  .toc-head {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    padding: 0.15rem 0.35rem 0.6rem;
    font: 500 13px/1.4 var(--font-mono);
    font-variation-settings: 'MONO' 1;
    font-variation-settings: 'MONO' 1;
    color: rgb(var(--muted));
  }


  ul {
    display: grid;
    gap: 2px;
    border-left: 1px solid rgb(var(--border));
  }

  a {
    position: relative;
    display: block;
    padding: 0.32rem 0.7rem;
    font-size: 13.5px;
    line-height: 1.4;
    color: rgb(var(--muted));
    transition: color 0.15s;
  }
  a.sub {
    padding-left: 1.4rem;
    font-size: 13px;
  }
  a:hover {
    color: rgb(var(--ink));
  }
  a.active {
    color: rgb(var(--ink));
    font-weight: 550;
  }
  a.active::before {
    content: '';
    position: absolute;
    left: -1.5px;
    top: 4px;
    bottom: 4px;
    width: 2px;
    background: rgb(var(--accent));
  }

  /* small screens use the floating pill instead */
  @media (max-width: 1023px) {
    .toc {
      display: none;
    }
  }

  /* ---------- floating pill + bottom sheet (small screens only) ---------- */
  .toc-pill {
    --gap: clamp(1rem, 3vw, 2rem);
    position: fixed;
    z-index: 30;
    left: var(--gap);
    bottom: calc(var(--gap) + 2px);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 48px;
    /* leave room for the back-to-top button on the right */
    max-width: calc(100vw - 2 * var(--gap) - 52px - 12px);
    padding: 0 1rem 0 0.85rem;
    border: 1px solid rgb(var(--border-strong));
    color: rgb(var(--ink));
    background: rgb(var(--panel));
    font-size: 13.5px;
    font-weight: 550;
    opacity: 0;
    translate: 0 12px;
    pointer-events: none;
    transition:
      opacity 0.25s,
      translate 0.25s;
    view-transition-name: toc-pill;
  }
  .toc-pill svg {
    flex-shrink: 0;
    color: rgb(var(--accent));
  }
  .toc-pill .current {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .toc-pill.shown {
    opacity: 1;
    translate: 0 0;
    pointer-events: auto;
  }

  .toc-sheet {
    /* a dialog anchored to the bottom edge */
    inset: auto 0 0 0;
    width: 100%;
    max-width: 100%;
    max-height: 75dvh;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    overflow: visible;
  }
  .toc-sheet::backdrop {
    background: rgb(43 26 35 / 0.55);
  }
  .toc-sheet[open] .panel {
    animation: sheet-up 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .panel {
    display: flex;
    flex-direction: column;
    max-height: 75dvh;
    padding: 0.5rem 1rem calc(1rem + env(safe-area-inset-bottom));
    border: 1px solid rgb(var(--border));
    border-bottom: 0;
    background: rgb(var(--bg));
  }
  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0.35rem 0.75rem;
    font: 500 13px/1.4 var(--font-mono);
    font-variation-settings: 'MONO' 1;
    font-variation-settings: 'MONO' 1;
    color: rgb(var(--muted));
  }
  .close {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    color: rgb(var(--ink));
    background: rgb(var(--ink) / 0.06);
  }
  .panel ul {
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .panel a {
    padding-block: 0.55rem;
    font-size: 15px;
  }
  .panel a.sub {
    font-size: 14px;
  }
  @keyframes sheet-up {
    from {
      translate: 0 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .toc-sheet[open] .panel {
      animation: none;
    }
  }
  @media (min-width: 1024px) {
    .toc-pill,
    .toc-sheet {
      display: none;
    }
  }
</style>
