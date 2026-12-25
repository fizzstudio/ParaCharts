// CHECKS A BUILT STORYBOOK: that it holds every file its charts ask for, and
// that its pages work from a subfolder, such as /ParaCharts/storybook/.
//
// Charts load their manifests while the page is open, so a missing one doesn't
// fail the build; it only leaves an empty chart on the published site. This
// reads the built files and fails instead.
//
// Usage: npm run check:storybook-static (after npm run build:storybook-static)

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Where charts look for manifests, relative to the page (see paraloader.ts) */
const CHART_DATA = 'node_modules/@fizz/chart-data/data/';

/** The built pages: Storybook's own, and the one that shows each story */
const PAGES = ['index.html', 'iframe.html'];

/**
 * The chart-data manifests a built script names, such as
 * 'manifests/pie-manifest-dark-matter.json', each listed once.
 */
export function manifestsNamedIn(script: string): string[] {
  const names = script.matchAll(/["'`](manifests\/[^"'`\\\s]+\.json)/g);
  return [...new Set([...names].map((match) => match[1]))];
}

/**
 * Files a built script loads relative to itself: the stories' own manifests,
 * from new URL('./name.json', import.meta.url). Small ones are built into the
 * script as data: URLs, which can't go missing, so they're left out.
 */
export function assetsNamedIn(script: string): string[] {
  // Storybook keeps each story's source, as text, to show in its docs. A
  // new URL() written there never runs, so it's left out.
  const code = script.replace(/originalSource:`(?:\\.|[^`\\])*`/g, '');
  const names = code.matchAll(/new URL\(\s*["'`]([^"'`$]+)["'`]\s*,\s*import\.meta\.url/g);
  return [...new Set([...names].map((match) => match[1]))]
    .filter((name) => !/^[a-z][a-z\d+.-]*:/i.test(name));
}

/**
 * Addresses in a page that start at the top of the site ("/logo.svg"), which
 * are wrong when the page is in a subfolder. "//host" is another site.
 */
export function rootPathsIn(html: string): string[] {
  const paths = html.matchAll(/\b(?:src|href)=["'](\/(?!\/)[^"']*)["']/g);
  return [...new Set([...paths].map((match) => match[1]))];
}

/** Every problem found in the build in `folder`, and how many manifests it names */
export function checkBuild(folder: string): { problems: string[]; manifestCount: number } {
  // Compared with a listing, not by asking for each file: macOS ignores case
  // in file names, and GitHub Pages doesn't
  const files = new Set(
    fs.readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .map((name) => name.split(path.sep).join('/'))
  );
  const read = (name: string) => fs.readFileSync(path.join(folder, name), 'utf8');
  const problems: string[] = [];
  const manifests = new Set<string>();

  for (const page of PAGES) {
    if (!files.has(page)) {
      problems.push(`${page} is missing`);
      continue;
    }
    for (const address of rootPathsIn(read(page))) {
      problems.push(`${page} uses ${address}, which won't be found from a subfolder`);
    }
  }

  // Only the stories' scripts (assets/), not Storybook's own (sb-*/)
  for (const script of files) {
    if (!script.startsWith('assets/') || !script.endsWith('.js')) continue;
    const text = read(script);
    manifestsNamedIn(text).forEach((name) => manifests.add(name));
    for (const name of assetsNamedIn(text)) {
      const file = path.posix.join(path.posix.dirname(script), name);
      if (!files.has(file)) problems.push(`${script} loads ${file}, which is missing`);
    }
  }

  for (const name of manifests) {
    if (!files.has(CHART_DATA + name)) problems.push(`${CHART_DATA}${name} is missing`);
  }
  // Finding none means the build's format changed and this no longer checks
  // anything, not that all is well
  if (manifests.size === 0) problems.push('No chart manifests are named in assets/*.js');

  return { problems, manifestCount: manifests.size };
}

// Run as a script, not when the unit tests import it
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2] ?? 'storybook-static';
  if (!fs.existsSync(folder)) {
    console.error(`${folder} doesn't exist. Run npm run build:storybook-static first.`);
    process.exit(1);
  }
  const { problems, manifestCount } = checkBuild(folder);
  if (problems.length > 0) {
    console.error(`${folder} has ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`${folder}: all ${manifestCount} chart manifests are there, and the pages work from a subfolder.`);
}
