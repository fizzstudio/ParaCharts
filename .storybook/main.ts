/* ParaCharts: Storybook Config
Copyright (C) 2025 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

import type { StorybookConfig } from "@storybook/web-components-vite";

// THE CHARTS' DATA: stories load their manifests from this path, relative to
// the page, while the page is open (CHART_DATA_MODULE_PREFIX in
// lib/loader/paraloader.ts).
const CHART_DATA = 'node_modules/@fizz/chart-data/data';

const NOINDEX = '<meta name="robots" content="noindex">';

const config: StorybookConfig = {
  stories: [
    "../src/stories/*.stories.@(js|jsx|mjs|ts|tsx)",
    "../src/stories/autogen/**/*.stories.@(js|jsx|mjs|ts|tsx)"
  ],

  addons: [
    "@storybook/addon-links"
  ],

  framework: {
    name: "@storybook/web-components-vite",
    options: {},
  },

  // STATIC FILES. public/ holds the logo and the favicon; Storybook uses a
  // favicon.svg it finds here in place of its own.
  //
  // A published Storybook has no node_modules, so the build copies the
  // charts' data to the same path beside its pages. Only the build: the dev
  // server already serves node_modules, and listing the data here would break
  // it. Storybook answers for these folders before Vite does, so
  // chart_catalog.json, which chartSelectorHelper.ts imports, would arrive as
  // plain JSON instead of as a module.
  staticDirs: async (dirs = [], { configType }) => [
    ...dirs,
    '../public',
    ...(configType === 'PRODUCTION'
      ? [{ from: `../${CHART_DATA}`, to: `/${CHART_DATA}` }]
      : []),
  ],

  // The published Storybook is for the team: ask search engines to skip it,
  // both its own page and the one that shows each story
  managerHead: (head = '') => `${head}\n${NOINDEX}`,
  previewHead: (head = '') => `${head}\n${NOINDEX}`,
};
export default config;
