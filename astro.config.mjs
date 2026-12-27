import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://astro.build/config
export default defineConfig({
  site: 'https://sam-eah.github.io',
  // Prefetch links on hover so client-side navigations feel instant.
  prefetch: true,
  integrations: [svelte(), sitemap()],
  markdown: {
    shikiConfig: {
      // colors come from the --astro-code-* variables in tailwind.css
      theme: 'css-variables',
    },
  },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '~': path.resolve(__dirname, './src'),
      },
    },
  },
});
