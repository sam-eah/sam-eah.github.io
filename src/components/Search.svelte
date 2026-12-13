<script lang="ts">
  import { onMount } from 'svelte';
  import fuzzy from 'fuzzy';
  import { navigate } from 'astro:transitions/client';

  interface SearchItem {
    id: string;
    title: string;
    summary: string;
    date: string;
  }

  let { posts = [] }: { posts: SearchItem[] } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let query = $state('');
  let selected = $state(0);
  let shortcut = $state('Ctrl');

  // Fuzzy on titles (typo-tolerant), then plain substring matches in summaries.
  function search(q: string): SearchItem[] {
    const byTitle = fuzzy.filter(q, posts, { extract: (p) => p.title }).map((r) => r.original);
    const needle = q.toLowerCase();
    const bySummary = posts.filter((p) => !byTitle.includes(p) && p.summary.toLowerCase().includes(needle));
    return [...byTitle, ...bySummary].slice(0, 8);
  }

  const results = $derived(query.trim() ? search(query.trim()) : posts.slice(0, 6));

  $effect(() => {
    // reset the highlighted row whenever the result list changes
    void results;
    selected = 0;
  });

  function open() {
    dialog?.showModal();
    input?.select();
  }

  function go(item: SearchItem | undefined) {
    if (!item) return;
    dialog?.close();
    navigate(`/blog/${item.id}/`);
  }

  function onInputKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selected = Math.min(selected + 1, results.length - 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      selected = Math.max(selected - 1, 0);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(results[selected]);
    }
  }

  onMount(() => {
    const isMac = /mac|iphone|ipad/i.test(navigator.userAgent);
    shortcut = isMac ? '⌘' : 'Ctrl';
    const onKey = (event: KeyboardEvent) => {
      if ((isMac ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
</script>

<button type="button" class="trigger" onclick={open} aria-label="Search articles" aria-keyshortcuts="Control+K Meta+K">
  <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path stroke-linecap="round" d="m16.5 16.5 4 4" />
  </svg>
  <span class="label">Search</span>
  <kbd>{shortcut} K</kbd>
</button>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog?.close()} aria-label="Search articles">
  <div class="panel">
    <div class="field">
      <svg class="h-4 w-4 shrink-0 text-dim" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path stroke-linecap="round" d="m16.5 16.5 4 4" />
      </svg>
      <input
        bind:this={input}
        bind:value={query}
        onkeydown={onInputKey}
        type="search"
        placeholder="Search articles…"
        aria-label="Search articles"
        autocomplete="off"
      />
      <kbd>Esc</kbd>
    </div>

    <p class="caption">{query.trim() ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'Latest articles'}</p>

    {#if results.length}
      <ul role="listbox" aria-label="Results">
        {#each results as item, i (item.id)}
          <li role="option" aria-selected={i === selected}>
            <a href="/blog/{item.id}/" class:selected={i === selected} onmouseenter={() => (selected = i)} onclick={() => dialog?.close()}>
              <span class="title">{item.title}</span>
              <span class="meta">{item.date} · {item.summary}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">No article matches “{query}”.</p>
    {/if}
  </div>
</dialog>

<style>
  .trigger {
    display: inline-flex;
    height: 2.25rem;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.65rem;
    border-radius: 12px;
    font-size: 13px;
    color: rgb(var(--muted));
    border: 1px solid rgb(var(--border));
    background: rgb(var(--panel));
    transition: color 0.2s, border-color 0.2s, background 0.2s;
  }
  .trigger:hover {
    color: rgb(var(--ink));
    border-color: rgb(var(--border-strong));
    background: rgb(var(--panel-2));
  }
  .trigger .label,
  .trigger kbd {
    display: none;
  }
  @media (min-width: 640px) {
    .trigger {
      padding-right: 0.4rem;
    }
    .trigger .label,
    .trigger kbd {
      display: inline;
    }
  }

  kbd {
    padding: 0.1rem 0.4rem;
    border-radius: 6px;
    font: 500 11px/1.5 var(--font-mono);
    color: rgb(var(--dim));
    border: 1px solid rgb(var(--border));
    background: rgb(var(--panel-2));
  }

  dialog {
    width: min(640px, calc(100vw - 2rem));
    max-height: min(560px, calc(100dvh - 6rem));
    margin: 12vh auto auto;
    padding: 0;
    border-radius: 18px;
    color: rgb(var(--text));
    border: 1px solid rgb(var(--border-strong));
    background: rgb(var(--bg));
    box-shadow: 0 40px 120px -30px rgb(0 0 0 / 0.6), 0 0 0 1px rgb(var(--teal) / 0.08);
  }
  dialog[open] {
    animation: pop 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  dialog::backdrop {
    background: rgb(4 7 13 / 0.55);
    backdrop-filter: blur(6px);
  }
  @keyframes pop {
    from {
      opacity: 0;
      scale: 0.97;
      translate: 0 -6px;
    }
  }

  .panel {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.95rem 1.1rem;
    border-bottom: 1px solid rgb(var(--border));
  }
  input {
    flex: 1;
    min-width: 0;
    font-size: 16px;
    color: rgb(var(--ink));
    background: transparent;
    outline: none;
  }
  input::placeholder {
    color: rgb(var(--dim));
  }
  input::-webkit-search-cancel-button {
    display: none;
  }

  .caption {
    padding: 0.8rem 1.1rem 0.3rem;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgb(var(--dim));
  }

  ul {
    overflow-y: auto;
    padding: 0.25rem 0.5rem 0.6rem;
  }
  ul a {
    display: grid;
    gap: 0.15rem;
    padding: 0.65rem 0.75rem;
    border-radius: 12px;
    border: 1px solid transparent;
  }
  ul a.selected {
    border-color: rgb(var(--teal) / 0.3);
    background: rgb(var(--teal) / 0.07);
  }
  .title {
    font-weight: 600;
    color: rgb(var(--ink));
  }
  .meta {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 13px;
    color: rgb(var(--muted));
  }
  .empty {
    padding: 1.5rem 1.1rem 1.75rem;
    color: rgb(var(--muted));
  }
</style>
