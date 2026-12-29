/// <reference types="vitest/config" />
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';

import packageConfig from './package.json';
import * as child from 'child_process';

const commitHash = child.execSync('git rev-parse --short HEAD').toString();
const __dirname = dirname(fileURLToPath(import.meta.url));

// VOICES AS THEY ARE: the dev server (Storybook's, and the browser tests')
// serves voices/ byte for byte, as a site's web server would. Otherwise Vite
// transforms the runtime's .mjs files as it serves them (rewriting their
// imports, adding a source map), so they fail the runtime integrity check
// (lib/speech/hosted/runtime_integrity.ts) and the voices don't load. Dev
// server only; the build doesn't use it.
const VOICE_TYPES: Record<string, string> = {
  '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm',
  '.json': 'application/json', '.onnx': 'application/octet-stream', '.md': 'text/markdown',
};
function serveVoicesAsIs(): Plugin {
  const root = resolve(__dirname, 'voices');
  return {
    name: 'paracharts:serve-voices-as-is',
    configureServer(server) {
      // Added here (not in a returned hook), so it runs before Vite's own
      // transforms
      server.middlewares.use('/voices', (req, res, next) => {
        const file = resolve(root, '.' + decodeURIComponent((req.url ?? '/').split('?')[0]));
        // Only files inside voices/
        if (!file.startsWith(root + sep)) return next();
        let size: number;
        try {
          const stat = statSync(file);
          if (!stat.isFile()) return next();
          size = stat.size;
        } catch {
          return next();
        }
        res.setHeader('Content-Type', VOICE_TYPES[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Content-Length', size);
        if (req.method === 'HEAD') return res.end();
        createReadStream(file).pipe(res);
      });
    },
  };
}

// FONT LICENSES: the bundled fonts are built into the library's own file, so
// the license each one has to come with (lib/assets/*-LICENSE.txt) goes in
// dist/licenses/
function shipFontLicenses(): Plugin {
  const assets = resolve(__dirname, 'lib/assets');
  return {
    name: 'paracharts:ship-font-licenses',
    apply: 'build',
    generateBundle() {
      for (const file of readdirSync(assets).filter(name => name.endsWith('-LICENSE.txt'))) {
        this.emitFile({ type: 'asset', fileName: `licenses/${file}`, source: readFileSync(resolve(assets, file)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [serveVoicesAsIs(), shipFontLicenses()],

  define: {
    __APP_VERSION__: JSON.stringify(packageConfig.version),
    __COMMIT_HASH__: JSON.stringify(commitHash),
  },

  build: {
    lib: {
      entry: resolve(__dirname, 'lib/index.ts'),
      name: 'paracharts',
      fileName: 'paracharts',
      formats: ['es']
    },
    sourcemap: true,
    rollupOptions: {
      output: {
        intro: `window.process = {
          env: {
            NODE_ENV: "production"
          }
        };`
      }
    }
  },

  // The downloaded voices' worker (lib/speech/hosted/paradee_worker.ts) is a
  // module worker
  worker: { format: 'es' },
  // Built asset URLs (the worker's) relative to the chunk that loads them.
  // Otherwise the build writes new URL("/assets/paradee_worker-….js",
  // import.meta.url), which points at the site root, not at the package.
  // Build only; the dev server is unchanged.
  experimental: {
    renderBuiltUrl: () => ({ relative: true }),
  },

  server: {
    port: 5180,
    fs: {
      allow: ['..']
    }
  },

  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/tests/unit/**/*.test.ts'],
          environment: 'happy-dom'
        }
      },

      {
        // Inline projects don't inherit the root's plugins
        plugins: [serveVoicesAsIs()],
        test: {
          name: 'browser',
          include: ['src/tests/browser/**/*.test.ts'],
          fileParallelism: false,
          browser: {
            enabled: true,
            provider: 'playwright',
            instances: [{ browser: 'chromium' }],
            headless: true
          }
        }
      }
    ]
  },

  optimizeDeps: {
    include: [
      'lit',
      'lit/decorators.js',
      'lit/directives/ref.js',
      'lit/directives/class-map.js',
      'lit/directives/unsafe-html.js',
      'lit/directives/style-map.js',
      'lit/static-html.js',
      // Not ours: Storybook's web-components renderer imports it
      // (isTemplateResult), and Storybook serves its renderer unbundled. Left
      // out of this list, that import loaded a second, unbundled copy of
      // lit-html from node_modules beside the prebundled one, and Lit warned
      // "Multiple versions of Lit loaded" on every story. Listed, it shares
      // the one prebundled copy.
      'lit/directive-helpers.js',
      '@lit-app/state',
      'immer',
      '@fizz/chartsignal-internal',
      'decimal.js',
      'papaparse'
    ]
  }
});
