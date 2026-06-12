/* ParaCharts: Accessible Charts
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

import { css } from 'lit';
import { SeriesAnalyzer } from '@fizz/series-analyzer';
import { AiSeriesPairMetadataAnalyzer } from '@fizz/paramodel';
import { getLogger } from '@fizz/logger';
import { ParaChart } from '../lib/parachart/parachart';

// NOTE: We cannot use the `customElement` decorator here as that would clash with `ParaCharts`
export class ParaChartAi extends ParaChart {

  static styles = [
    css`
      figure {
        display: inline-flex;
        flex-direction: column;
        margin: 0;
      }
      figure.scalable {
        width: 100%;
      }
      #paraviews {
        display: flex;
      }
    `
  ];

  constructor() {
    super(SeriesAnalyzer, AiSeriesPairMetadataAnalyzer);
    this.log = getLogger("ParaChartAi");
    this.log.info('AI-enhanced ParaChart created');
  }

}
