# Demo site

Pages for the GitHub Pages site, beside the docs and Storybook:

- `demo/`: the showcase, for customers and collaborators, at `/ParaCharts/demo/`
- `team/`: the team page, at `/ParaCharts/team/`

Everything here is public. Don't put customer names, plans, or testers' details in it.

- `npm run demo-site:dev` shows the pages while you edit them. Links to the docs and Storybook only work on the full site.
- `npm run demo-site:build` builds them into `demo-site/dist/`.

## The whole site

The site is the docs, these pages, and Storybook. Build and Test publishes it on each push to `develop`, once everything has passed. To see it on your own computer:

1. Build each part: `npm run docs:build`, `npm run demo-site:build`, and `npm run build:storybook-static`.
2. Run `npm run demo-site:assemble` to put them together in `temp/site/`.
3. Run `npm run demo-site:preview` to open it.

## Dark mode

Pages and charts are light until the reader turns on Dark mode. The switch (`public/demo-theme.js`) sets the charts' own saved theme, so it also applies to Storybook on the same site.

The charts' data, in `public/demo/data/`, is copied from `@fizz/chart-data`.
