# Demo site

Pages for the GitHub Pages site, beside the docs and Storybook:

- `demo/`: the showcase, for customers and collaborators, at `/ParaCharts/demo/`
- `team/`: the team page, at `/ParaCharts/team/`

Everything here is public. Don't put customer names, plans, or testers' details in it.

- `npm run demo-site:dev` shows the pages while you edit them. Links to the docs and Storybook only work on the full site.
- `npm run demo-site:build` builds them into `demo-site/dist/`.

The charts' data, in `public/demo/data/`, is copied from `@fizz/chart-data`.
