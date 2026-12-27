// THE PALETTES PAGE'S CHARTS: different kinds, with from one to ten colors, in
// the order of its menu. To add one, put its data in public/tools/palettes/data/.
import { type SettingsInput } from '../../../lib/config/config_types';

export interface PaletteChart {
  name: string;
  /** Its data's address, from the page. The showcase's charts share its copy. */
  data: string;
  config?: SettingsInput;
}

export const CHARTS: PaletteChart[] = [
  { name: 'Household income: line, 1 color', data: '../../demo/data/household-income.json' },
  { name: 'EU economic growth: line, 2 colors', data: 'data/eu-gdp.json' },
  { name: 'Car sales: line, 4 colors', data: '../../demo/data/car-sales.json' },
  { name: 'The universe: pie', data: '../../demo/data/universe.json' },
  {
    name: 'Southeast Asian economies: stacked column, 10 countries',
    data: '../../demo/data/asean-gdp.json',
    // As in Storybook's demo: ten small parts leave little room for totals
    config: { 'type.column.isDrawTotalLabels': false },
  },
  { name: 'Construction machinery: stacked column, 5 colors', data: 'data/construction.json' },
  { name: 'Old Faithful: scatter, colored by cluster', data: '../../demo/data/geyser.json' },
];
