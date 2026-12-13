<script lang="ts">
  import { onMount } from 'svelte';

  interface Heading {
    depth: number;
    slug: string;
    text: string;
  }

  let { headings = [] }: { headings: Heading[] } = $props();

  let active = $state('');
  let open = $state(false);

  // Highlight the last heading that has scrolled past the top of the viewport.
  onMount(() => {
    const targets = headings
      .map((h) => document.getElementById(h.slug))
      .filter((el): el is HTMLElement => el !== null);

    const update = () => {
      const offset = 120;
      let current = targets[0]?.id ?? '';
      for (const el of targets) {
        if (el.getBoundingClientRect().top - offset <= 0) current = el.id;
        else break;
      }
      active = current;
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
  <button type="button" class="toc-head" aria-expanded={open} onclick={() => (open = !open)}>
    <span>On this page</span>
    <svg class="chevron" class:rotated={open} width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        d="M5.293 7.293a1 1 0 0 1 1.414 0L10 10.586l3.293-3.293a1 1 0 1 1 1.414 1.414l-4 4a1 1 0 0 1-1.414 0l-4-4a1 1 0 0 1 0-1.414z"
      />
    </svg>
  </button>

  <ul class:open>
    {#each headings as heading (heading.slug)}
      <li>
        <a
          href="#{heading.slug}"
          class:sub={heading.depth > 2}
          class:active={active === heading.slug}
          aria-current={active === heading.slug ? 'location' : undefined}
          onclick={() => (open = false)}
        >
          {heading.text}
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .toc {
    position: sticky;
    top: calc(var(--header-h) + 24px);
    max-height: calc(100dvh - var(--header-h) - 48px);
    overflow-y: auto;
    scrollbar-width: thin;
    padding: 0.9rem;
    border-radius: 16px;
    border: 1px solid rgb(var(--border));
    background: rgb(var(--panel));
  }

  .toc-head {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    padding: 0.15rem 0.35rem 0.6rem;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: rgb(var(--muted));
  }

  .chevron {
    transition: rotate 0.2s;
  }
  .chevron.rotated {
    rotate: 180deg;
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
    border-radius: 2px;
    background: var(--grad);
    box-shadow: 0 0 10px rgb(var(--teal) / 0.7);
  }

  @media (min-width: 1024px) {
    .toc-head {
      pointer-events: none;
    }
    .chevron {
      display: none;
    }
  }

  @media (max-width: 1023px) {
    .toc {
      position: static;
      max-height: none;
    }
    ul:not(.open) {
      display: none;
    }
  }
</style>
