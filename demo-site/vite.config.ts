// THE DEMO SITE'S PAGES (README.md): the showcase and the team page, built
// from the ParaCharts source, so they always show this commit's charts.
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

import packageConfig from '../package.json';
import { fillBuildInfo } from './src/build_info';

const here = fileURLToPath(new URL('.', import.meta.url));
const git = (command: string) => execSync(`git ${command}`, { cwd: here }).toString().trim();
const commit = git('rev-parse HEAD');

export default defineConfig({
  root: here,
  // Addresses relative to each page, so the site works from a subfolder
  // (/ParaCharts/ on GitHub Pages)
  base: './',

  // The same values the library's own build defines (../vite.config.ts)
  define: {
    __APP_VERSION__: JSON.stringify(packageConfig.version),
    __COMMIT_HASH__: JSON.stringify(commit.slice(0, 8)),
  },

  plugins: [{
    name: 'demo-site:build-info',
    // Written into the page as it's built, so it's there without JavaScript
    transformIndexHtml: (html) => fillBuildInfo(html, {
      version: packageConfig.version,
      commit,
      date: git('log -1 --format=%cI'),
    }),
  }],

  worker: { format: 'es' },
  server: { port: 5190, fs: { allow: ['..'] } },
  build: {
    outDir: 'dist',
    // The docs share the top of the site, and have an assets/ of their own
    assetsDir: 'demo-assets',
    emptyOutDir: true,
    rollupOptions: {
      input: ['demo', 'team', 'tools/localization', 'tools/palettes']
        .map((page) => resolve(here, page, 'index.html')),
    },
  },
});
