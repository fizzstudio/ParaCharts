// FONT LINK: the chart's and the caption's fonts following each other
// (lib/common/font_link.ts).
import { describe, it, expect } from 'vitest';
import { linkedFontFamilies, chartFamilySetting } from '../../../../lib/common/font_link';

describe('linkedFontFamilies', () => {
  it('gives each its own font with no link', () => {
    expect(linkedFontFamilies('none', 'Inter', 'Georgia')).toEqual({ chart: 'Inter', caption: 'Georgia' });
  });

  it('points the chart at the caption\'s font to match it', () => {
    expect(linkedFontFamilies('matchCaption', 'Inter', 'Georgia'))
      .toEqual({ chart: 'var(--caption-font-family)', caption: 'Georgia' });
  });

  it('points the caption at the chart\'s font to set it', () => {
    expect(linkedFontFamilies('setCaption', 'Inter', 'Georgia'))
      .toEqual({ chart: 'Inter', caption: 'var(--chart-font-family)' });
  });

  it('never points both at each other', () => {
    for (const link of ['none', 'matchCaption', 'setCaption'] as const) {
      const { chart, caption } = linkedFontFamilies(link, 'a', 'b');
      expect(chart.includes('--caption-font-family') && caption.includes('--chart-font-family')).toBe(false);
    }
  });
});

describe('chartFamilySetting', () => {
  it('is the caption\'s family when the chart matches it, else the chart\'s', () => {
    expect(chartFamilySetting('matchCaption', 'Inter', 'Georgia')).toBe('Georgia');
    expect(chartFamilySetting('setCaption', 'Inter', 'Georgia')).toBe('Inter');
    expect(chartFamilySetting('none', 'Inter', 'Georgia')).toBe('Inter');
  });
});
