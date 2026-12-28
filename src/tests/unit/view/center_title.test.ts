// WHERE A PIE'S OR DONUT'S TITLE GOES: in its center or above it, never both
// (PastryChartInfo in lib/chart_types/pastry_chart.ts)
import { describe, it, expect } from 'vitest';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import { PastryChartInfo } from '../../../../lib/chart_types/pastry_chart';

/** A donut's chart info, with only what deciding on the title needs */
function donut({ isTooBig = false, centerLabel = 'title', isDrawTitle = true } = {}) {
  const info = Object.create(PastryChartInfo.prototype) as PastryChartInfo;
  return Object.assign(info, {
    _type: 'donut',
    _paraState: {
      title: 'Division of energy in the Universe',
      config: {
        chart: { isTactileEnabled: false, title: { isDrawTitle } },
        type: { donut: { centerLabel, annularThickness: 0.5 } },
      },
    },
    isCenterTitleTooBig: isTooBig,
  });
}

describe('the title', () => {
  it('is in the center, and not above, if it fits', () => {
    expect(donut().hasCenterTitle).toBe(true);
    expect(donut().shouldDrawTitle()).toBe(false);
  });

  it('is above, and not in the center, if it doesn\'t fit', () => {
    expect(donut({ isTooBig: true }).hasCenterTitle).toBe(false);
    expect(donut({ isTooBig: true }).shouldDrawTitle()).toBe(true);
    // It's still wanted there, for when there's room
    expect(donut({ isTooBig: true }).wantsCenterTitle).toBe(true);
  });

  it('is above if it isn\'t set to be in the center', () => {
    expect(donut({ centerLabel: 'none' }).hasCenterTitle).toBe(false);
    expect(donut({ centerLabel: 'none' }).shouldDrawTitle()).toBe(true);
  });

  it('isn\'t put above a chart whose title is turned off', () => {
    expect(donut({ isTooBig: true, isDrawTitle: false }).shouldDrawTitle()).toBe(false);
  });
});
