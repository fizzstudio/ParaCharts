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

import type { Preview } from "@storybook/web-components-vite";
import { offerDownloadedVoices } from "../lib/speech/hosted/offer";

// On the dev server, every story offers the downloaded voices; users switch
// them on with "Use downloaded voices" in the Voice Settings dialog, and
// nothing downloads until they do. Run `npm run fetch-models` once first, or ticking the box
// reports that the voices couldn't be loaded. Pages offer them the same way,
// with the public offerDownloadedVoices() (this is the internal function it
// calls).
//
// A built Storybook doesn't offer them: their files aren't in the repo, so
// they aren't in the build either, and readers would see an option that can't
// work.
if (import.meta.env.DEV) {
  offerDownloadedVoices({
    modelsUrl: '/voices/paradee-v1.3/',
    runtimeUrl: '/voices/ort/',
  });
}

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
      disableSaveFromUI: true
    },
    options: {
      storySort: {
        order: [
          'CSUN', 
          'Charts', [
            'Pastry Charts', 
            'Bar Charts', [
              'Single Bar Charts',
              'Multi Bar Charts',
              '100% Bar Charts',
              'Single Column Charts',
              'Multi Column Charts',
              '100% Column Charts',
              'Single Lollipop Charts',
              'Multi Lollipop Charts',
            ],
            'Line Charts',[
              'Single Line Charts',
              'Multi Line Charts',
              'Single Stepline Charts',
              'Multi Stepline Charts'
            ],
            'Area Charts', [
              'Single Area Charts',
              'Multi Area Charts',
              '100% Area Charts',
            ],
            'Scatter Charts',
            'Histograms',
            'Heat Maps'
          ]
        ],
        method: 'alphabetical'
      },
    },
  }
};

export default preview;
