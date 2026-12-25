// NUMBER FIELDS: a Control Panel number field (the text field control with a
// number input) saves only numbers the setting allows.
//
// Why: clearing a field saved NaN as the setting. A number outside the
// field's range was saved too. And where a validator rejected a value, as on
// the y-axis fields, each keystroke on the way to a good one opened a message
// dialog: with a minimum of 100, the 2 of 200.
import { describe, it, expect, afterEach } from 'vitest';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';
import {
  allowedNumber, type TextfieldSettingControl, type TextfieldSettingControlOptions
} from '../../../../lib/components/settings/textfield';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

/** A number field on its own, what it saves, and the messages it asks for */
async function numberField(
  value: number,
  options: Partial<TextfieldSettingControlOptions>,
  validator?: (value: unknown) => { err?: string }
) {
  const chart = document.createElement('para-chart') as ParaChart;
  const field = document.createElement('para-textfield-setting-control') as TextfieldSettingControl;
  const saved: unknown[] = [];
  const messages: string[] = [];
  (field as any)._updateSetting = (_key: string, newValue: unknown) => saved.push(newValue);
  field.addEventListener('invalidvalue', e => messages.push((e as CustomEvent).detail));
  field.globalState = chart.globalState;
  field.info = { key: 'chart.width', options: { inputType: 'number', ...options }, validator } as any;
  field.value = value;
  document.body.append(field);
  await field.updateComplete;
  const input = field.shadowRoot!.querySelector('input')!;
  return {
    input, saved, messages,
    type(text: string) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    },
    leave: () => input.dispatchEvent(new Event('change')),
  };
}

describe('allowedNumber', () => {
  it('keeps to the range, and to whole steps where there is a step', () => {
    expect(allowedNumber('12', { min: 1, max: 8 })).toBe(8);
    expect(allowedNumber('-3', { min: 1, max: 8 })).toBe(1);
    expect(allowedNumber('2.6', { step: 1 })).toBe(3);
    expect(allowedNumber('2.6', {})).toBe(2.6);
    expect(allowedNumber('-3', {})).toBe(-3);
  });

  it('is null for what is not a number', () => {
    expect(allowedNumber('', {})).toBeNull();
    expect(allowedNumber('-', {})).toBeNull();
  });
});

describe('a number field', () => {
  it('saves allowed numbers as they are typed', async () => {
    const { type, saved } = await numberField(5, { min: 1, max: 25 });
    type('1');
    type('12');
    expect(saved).toEqual([1, 12]);
  });

  it('saves nothing when cleared, and shows the setting again on leaving', async () => {
    const { input, type, leave, saved } = await numberField(5, { min: 1 });
    type('');
    leave();
    expect(saved).toEqual([]);
    expect(input.value).toBe('5');
  });

  it('waits for the end of a number that starts out of range', async () => {
    const { input, type, saved } = await numberField(20, { min: 5, max: 100 });
    type('3');
    expect(saved).toEqual([]);
    expect(input.value).toBe('3');
    type('30');
    expect(saved).toEqual([30]);
  });

  it('uses the nearest allowed number on leaving', async () => {
    const { input, type, leave, saved } = await numberField(20, { min: 5, max: 100 });
    type('300');
    leave();
    expect(saved).toEqual([100]);
    expect(input.value).toBe('100');
  });

  it("gives a validator's message only on leaving, and goes back to the setting", async () => {
    const over100 = (value: unknown) => (value as number) <= 100 ? { err: 'too low' } : {};
    const { input, type, leave, saved, messages } = await numberField(150, {}, over100);
    type('2');
    type('20');
    expect(messages).toEqual([]);
    leave();
    expect(messages).toEqual(['too low']);
    expect(input.value).toBe('150');
    type('200');
    leave();
    expect(saved).toEqual([200]);
    expect(messages).toHaveLength(1);
  });
});
