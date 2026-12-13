/**
 * Run `setup` once per page: on the first load and after every client-side
 * navigation.
 *
 * Listening to `astro:page-load` alone is racy on the first load: the router
 * can fire it before a page script has run (slower phones especially), and the
 * script then never sets up. So we also run right away, and remember which
 * page (the swapped <body>) has already been set up to avoid running twice.
 */
export function onPageLoad(setup: () => void) {
  const done = new WeakSet<HTMLElement>();
  const run = () => {
    if (done.has(document.body)) return;
    done.add(document.body);
    setup();
  };
  document.addEventListener('astro:page-load', run);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
}
