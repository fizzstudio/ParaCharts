// PUTS THE PUBLISHED SITE TOGETHER from its separate builds, in one folder:
//
//   /            the docs
//   /demo/       the showcase
//   /team/       the team page
//   /storybook/  Storybook
//
// Usage: npm run demo-site:assemble, after docs:build, demo-site:build, and
// build:storybook-static

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** A built folder, and where it goes on the site ('' is the top) */
export interface SitePart {
  from: string;
  to: string;
}

const PARTS: SitePart[] = [
  { from: 'docs/.vitepress/dist', to: '' },
  { from: 'demo-site/dist', to: '' },
  { from: 'storybook-static', to: 'storybook' },
];

/** Pages that must be there, or the site isn't worth publishing */
const PAGES = [
  'index.html', 'demo/index.html', 'team/index.html', 'tools/localization/index.html',
  'tools/palettes/index.html', 'storybook/index.html',
];

const filesIn = (folder: string) =>
  fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));

/** Copy the parts into `site`, replacing what was there; returns how many files */
export function assembleSite(parts: SitePart[], site: string, pages: string[] = PAGES): number {
  // Checked before anything is replaced
  const missing = parts.filter(({ from }) => !fs.existsSync(from)).map(({ from }) => from);
  if (missing.length > 0) throw new Error(`Not built yet: ${missing.join(', ')}`);

  // Two parts share the top of the site, and one could quietly replace the
  // other's file. Compared without case, since some computers ignore it.
  const owners = new Map<string, string>();
  for (const { from, to } of parts) {
    for (const name of filesIn(from)) {
      const place = path.join(to, name).toLowerCase();
      const owner = owners.get(place);
      if (owner) throw new Error(`${owner} and ${from} both have ${path.join(to, name)}`);
      owners.set(place, from);
    }
  }

  fs.rmSync(site, { recursive: true, force: true });
  for (const { from, to } of parts) {
    fs.cpSync(from, path.join(site, to), { recursive: true });
  }

  const absent = pages.filter((page) => !fs.existsSync(path.join(site, page)));
  if (absent.length > 0) throw new Error(`Missing from the site: ${absent.join(', ')}`);
  return owners.size;
}

// Run as a script, not when the unit tests import it
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = 'temp/site';
  try {
    console.log(`${site}: ${assembleSite(PARTS, site)} files.`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
