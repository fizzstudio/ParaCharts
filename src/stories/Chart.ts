
//import { KeymapsInput } from '../../lib';
import { type SettingsInput } from '../../lib/config/config_types';

import { html, nothing, TemplateResult } from 'lit';
import { type ChartType } from '../../lib/chart_types/chart_type';
import '../../lib';

export interface ChartProps {
  filename: string;
  manifestType?: 'url' | 'fizz-chart-data';
  config?: SettingsInput;  
  forcecharttype?: ChartType;
  slot?: TemplateResult;
  legendOrder?: 'lexical' | 'chart';
  description?: string;
}

/**
 * Primary UI component for user interaction
 */
export const Chart = ({ 
  filename, config, forcecharttype, slot, legendOrder, description, manifestType
}: ChartProps) => {
  return html`
  <para-chart 
    manifest=${filename}
    manifesttype=${manifestType ?? 'fizz-chart-data'} 
    .config=${config ?? {}}
    forcecharttype=${forcecharttype ?? nothing}
    type=${forcecharttype ?? nothing}
    description=${description ?? nothing}
    data-testid="para-chart"
  >
    <slot>${slot ?? ``}</slot>
    <span slot="settings"></span>
  </para-chart>
  `;
};
