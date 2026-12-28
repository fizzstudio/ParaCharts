// PIE AND DONUT LABELS (lib/view/layers/data/chart_type/pastry_labels.ts)
import { describe, it, expect } from 'vitest';
import {
  hasCenterTitle, movedContents, sliceLabelText,
} from '../../../../lib/view/layers/data/chart_type/pastry_labels';
import { configMetadata } from '../../../../lib/config/config_metadata';
import { defaultConfig } from '../../../../lib/config/config_defaults';

const ARCTIC = { series: 'Area', category: 'Arctic', percentage: '3%', value: '3.3' };

/** A dropdown's choices, by name, and what each sets */
function choices(group: string, setting: string): [string, string][] {
  const { controlOptions } = configMetadata[group]!.settings[setting] as unknown as
    { controlOptions: { options: string[]; values?: string[] } };
  const { options, values = options } = controlOptions;
  expect(values).toHaveLength(options.length);
  return options.map((name, i) => [name, values[i]]);
}

describe.each(['type.pie', 'type.donut'])('%s labels', (type) => {
  it.each(['insideLabels', 'outsideLabels'])('say what each choice for %s is called', (which) => {
    const said = choices(`${type}.${which}`, 'contents').map(([name, contents]) => [name, sliceLabelText(contents, ARCTIC)]);
    expect(Object.fromEntries(said)).toEqual({
      'none': '',
      'name': 'Arctic',
      'percentage': '3%',
      'value': '3.3',
      'percentage and value': '3% (3.3)',
      'name and percentage': 'Arctic 3%',
      'name, percentage, and value': 'Arctic 3% (3.3)',
    });
  });

  it('start at one of the choices', () => {
    const config = defaultConfig.type[type.split('.')[1] as 'pie' | 'donut'];
    const values = (group: string, setting: string) => choices(`${type}${group}`, setting).map(([, value]) => value);
    expect(values('.insideLabels', 'contents')).toContain(config.insideLabels.contents);
    expect(values('.outsideLabels', 'contents')).toContain(config.outsideLabels.contents);
    expect(values('.outsideLabels', 'leaderStyle')).toContain(config.outsideLabels.leaderStyle);
    expect(values('', 'centerLabel')).toContain(config.centerLabel);
  });
});

describe('a label\'s contents', () => {
  it('refuses a field there isn\'t', () => {
    expect(() => sliceLabelText('category:size', ARCTIC)).toThrow("'size'");
    expect(() => sliceLabelText('toString', ARCTIC)).toThrow();
  });
});

describe('an inside label that doesn\'t fit', () => {
  it('adds only what the outside label doesn\'t say', () => {
    expect(movedContents('category', 'percentage:(value)')).toBe('category');
    expect(movedContents('category', 'category:percentage')).toBe('');
    expect(movedContents('category:percentage:(value)', 'percentage')).toBe('category:(value)');
    expect(movedContents('value', 'percentage:(value)')).toBe('');
    expect(movedContents('category', '')).toBe('category');
  });
});

describe('the title', () => {
  it('is in the center only if there\'s a hole for it, and not in tactile mode', () => {
    const donut = { centerLabel: 'title', annularThickness: 0.5 };
    expect(hasCenterTitle(donut, false)).toBe(true);
    expect(hasCenterTitle(donut, true)).toBe(false);
    expect(hasCenterTitle({ ...donut, annularThickness: 1 }, false)).toBe(false);
    expect(hasCenterTitle({ ...donut, centerLabel: 'none' }, false)).toBe(false);
  });
});
