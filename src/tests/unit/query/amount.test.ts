// A value with its unit and multiplier, and several facts as a list
import { describe, expect, it } from 'vitest';
import { factsHTML } from '../../../../lib/common/fact';
import { Localization } from '../../../../lib/l10n/l10n';
import { type ControlsLanguage } from '../../../../lib/l10n/languages';
import { amountText, differenceText, isUnitInName, measureOf } from '../../../../lib/query';

const english = new Localization();
const both = (value: number, facet: Parameters<typeof measureOf>[0], decimals?: number) => {
  const measure = measureOf(facet, (unit, count) => count === 1 ? unit : `${unit}s`);
  return [amountText(value, measure, english, false, decimals), amountText(value, measure, english, true, decimals)];
};

describe('a value with its unit', () => {
  it.each([
    [224.8, { units: 'million dollars' }, '$224.8 million', '$224.8M'],
    [320, { units: 'million dollars' }, '$320 million', '$320M'],
    [2456.11, { units: 'USD', multiplier: 1e9 }, '$2,456.11 billion', '$2,456.11B'],
    [0.6, { units: 'KRW', multiplier: 1e12 }, '₩0.6 trillion', '₩0.6T'],
    [-7.66, { units: 'U.S. dollar', multiplier: 1e6 }, '-$7.66 million', '-$7.66M'],
    [54621, { units: 'USD' }, '$54,621', '$54,621'],
    [4.5, { units: 'USD', multiplier: 1 }, '$4.50', '$4.50'],
    [3.97, { multiplier: 1e6 }, '3.97 million', '3.97M'],
    [11.85, { multiplier: 0.01 }, '11.85%', '11.85%'],
    [73, { units: 'percent', multiplier: 0.01 }, '73%', '73%'],
    [0.45, { units: 'percent' }, '45%', '45%'],
    [22.2, { units: 'centimeter' }, '22.2 centimeters', '22.2 centimeters'],
    [1, { units: 'years' }, '1 year', '1 year'],
    [200, { units: 'visitor' }, '200 visitors', '200 visitors'],
    [21, { units: 'unit' }, '21', '21'],
    [21, undefined, '21', '21'],
  ])('%s in %j', (value, facet, text, short) => {
    expect(both(value, facet)).toEqual([text, short]);
  });

  it('keeps the decimals that the author wrote', () => {
    expect(both(45, { units: 'percent', multiplier: 0.01 }, 1)[0]).toBe('45.0%');
  });

  it('is written as the language does, even with no word for a million', () => {
    const inLanguage = (language: string) => amountText(224.8, measureOf({ units: 'USD', multiplier: 1e6 }), new Localization(() => language as ControlsLanguage));
    expect(inLanguage('es')).toBe('224,8 millones\u00a0US$');
    expect(inLanguage('ja')).toMatch(/2.248億/);
  });

  it('says percentage points for how far apart percentages are', () => {
    const measure = measureOf({ multiplier: 0.01 });
    expect(differenceText(0.6, measure, english)).toBe('0.6 percentage points');
    expect(differenceText(1, measure, english)).toBe('1 percentage point');
  });

  it('knows when the name has the unit already', () => {
    expect(isUnitInName('Eruption duration time in minutes', measureOf({ units: 'minute' }))).toBe(true);
    expect(isUnitInName('Sunlight', measureOf({ units: 'hour' }))).toBe(false);
  });
});

describe('facts', () => {
  it('are a list, with the shorter amounts, if there are several', () => {
    expect(factsHTML([{ text: '2022, $208.2 million', short: '2022, $208.2M' }, 'Datapoint 1 of 6.', ' ']))
      .toBe('<ul><li>2022, $208.2M.</li><li>Datapoint 1 of 6.</li></ul>');
  });

  it('are sentences, with amounts in full, if that\'s chosen', () => {
    expect(factsHTML([{ text: '2022, $208.2 million', short: '2022, $208.2M', isLead: true }, 'Datapoint 1 of 6'], 'sentences'))
      .toBe('<p>2022, $208.2 million. Datapoint 1 of 6.</p>');
    expect(factsHTML(['<img src=x>', 'b'], 'sentences')).not.toContain('<img');
  });

  it('are just the one, in full, if there\'s only one', () => {
    expect(factsHTML([{ text: '2022, $208.2 million', short: '2022, $208.2M' }])).toBe('2022, $208.2 million');
    expect(factsHTML([])).toBe('');
  });

  it('never put the data\'s own HTML on the page', () => {
    expect(factsHTML(['<img src=x onerror=alert(1)>', 'b'])).not.toContain('<img');
    expect(factsHTML(['<img src=x>'])).not.toContain('<img');
  });
});
