# Demo site

Pages for the GitHub Pages site, beside the docs and Storybook:

- `demo/`: the showcase, for customers and collaborators, at `/ParaCharts/demo/`
- `team/`: the team page, at `/ParaCharts/team/`
- `tools/localization/`: a first test of a tool for translators, at `/ParaCharts/tools/localization/`. Its code is in `src/localization/`. Add `?language=es-MX` to its address for a link to one language. To add a chart, put its data in `public/tools/localization/data/`, and its name and chart types in `DATASETS` in `charts.ts`; `localization_charts.test.ts` checks that the charts use every phrase they can. The museums, heating, plants, sleep, and shoes data is made up, and the rest is copied from `@fizz/chart-data`. To add a language, or a region of one, add it to `LANGUAGES` in `language.ts` there. Changes are saved in the translator's browser; "Download my changes" and "Load a file" move them to another computer or translator.
- `tools/palettes/`: how to make a color palette and save it, with charts to try it on, at `/ParaCharts/tools/palettes/`. Its charts are listed in `src/palettes/charts.ts`. Some share the showcase's data, in `public/demo/data/`.

Everything here is public. Don't put customer names, plans, or testers' details in it.

- `npm run demo-site:dev` shows the pages while you edit them. Links to the docs and Storybook only work on the full site.
- `npm run demo-site:build` builds them into `demo-site/dist/`.

## The whole site

The site is the docs, these pages, and Storybook. Build and Test publishes it each time a pull request is merged into `develop`, once everything has passed. To see it on your own computer:

1. Build each part: `npm run docs:build`, `npm run demo-site:build`, and `npm run build:storybook-static`.
2. Run `npm run demo-site:assemble` to put them together in `temp/site/`.
3. Run `npm run demo-site:preview` to open it.

## Dark mode

Pages and charts are light until the reader turns on Dark mode. The switch (`public/demo-theme.js`) sets the charts' own saved theme, so it also applies to Storybook on the same site.

The charts' data, in `public/demo/data/`, is copied from `@fizz/chart-data`.

## Maintaining the site

**Publish a change:** merge it into `develop`. The site updates by itself in a few minutes. The [team page](https://fizzstudio.github.io/ParaCharts/team/) shows which commit is live.

**If the site didn't update:** open the repo's Actions tab, and find the latest Build and Test run on `develop`. The last good version stays up until a run passes.

- If `build-and-test` failed, fix the problem, and merge the fix.
- If only `publish-site` failed, choose "Re-run failed jobs". If it says that `develop` isn't allowed, add it under Settings > Environments > `github-pages`.
- On a pull request, `publish-site` is always skipped. That's normal.

**Undo a change:** revert its pull request on GitHub, and merge the revert.

**Update what to test:** edit the "What to test now" list in `team/index.html`.

**Add a chart to the showcase:**

1. Put its data file in `public/demo/data/`.
2. In `demo/index.html`, copy a chart's `<section>`, change it, and add a link to the list of charts. Update the number of charts in the text, in the page's description, and on the team page.
3. Update the number of charts in `src/tests/unit/demo_site/demo_site.test.ts`.

**Add a page,** such as `/tools/`:

1. Make `tools/index.html` here. Copy the `<head>` and `<header>` from `team/index.html`, so it has the styles and the Dark mode switch. Remove the `noindex` line if searchers should find it.
2. Add it to `input` in `vite.config.ts`.
3. Add it to `PAGES` in `scripts/assembleSite.ts`, so the site can't publish without it.
4. Link to it from the team page.

**Add something with its own build,** as Storybook has:

1. Add its built folder, and where it goes on the site, to `PARTS` in `scripts/assembleSite.ts`.
2. Add its build to `.github/workflows/build-and-test.yml`, before "Put the site together".
