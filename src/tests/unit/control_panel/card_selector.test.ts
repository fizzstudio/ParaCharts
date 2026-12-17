// CARD SELECTOR: the chosen card's radio follows the `selected` property,
// even after the reader has clicked a card (lib/components/settings/card_selector.ts).
//
// Why: once a radio has been clicked, the browser stops reading its
// `checked` attribute. The card selector used to set the attribute, so when
// the choice changed from outside the control (Reset all putting the palette
// back), the old card's radio stayed checked: the reader couldn't choose
// that card again until they'd chosen another one first. Now `checked` is
// set as a property, against the radio's own state (live()).
//
// How: draw a card selector, click a card as the reader would, change
// `selected` from outside as Reset all does, and check which radio is
// checked and that clicking the reset card again chooses it.
import { describe, it, expect, afterEach } from 'vitest';
import '../../../../lib/components/settings/card_selector';
import type { CardSelector } from '../../../../lib/components/settings/card_selector';

const buttons = {
  cold: { label: 'Cold' },
  warm: { label: 'Warm' },
  diva: { label: 'Diva' },
};

async function drawSelector(selected: string) {
  const el = document.createElement('para-card-selector') as CardSelector;
  el.buttons = buttons;
  el.selected = selected;
  // Like the Colors tab: the host sets `selected` from the select event
  el.addEventListener('select', e => { el.selected = (e as CustomEvent<string>).detail; });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

// A card's radio, by key (its value is set as a property, not an attribute)
function radio(el: CardSelector, key: string) {
  return [...el.renderRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    .find(r => r.value === key)!;
}

const checkedKeys = (el: CardSelector) =>
  [...el.renderRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    .filter(r => r.checked).map(r => r.value);

afterEach(() => { document.body.replaceChildren(); });

describe('CardSelector', () => {
  it('checks the radio of the selected card', async () => {
    const el = await drawSelector('cold');
    expect(checkedKeys(el)).toEqual(['cold']);
  });

  it('follows a change from outside after the reader has clicked a card (Reset all)', async () => {
    const el = await drawSelector('cold');
    // The reader chooses Warm
    radio(el, 'warm').click();
    await el.updateComplete;
    expect(el.selected).toBe('warm');
    expect(checkedKeys(el)).toEqual(['warm']);
    // Reset all puts Cold back
    el.selected = 'cold';
    await el.updateComplete;
    expect(checkedKeys(el)).toEqual(['cold']);
    // And Warm can be chosen again at once
    radio(el, 'warm').click();
    await el.updateComplete;
    expect(el.selected).toBe('warm');
    expect(checkedKeys(el)).toEqual(['warm']);
  });

  it('lets the reader choose a card again after a change from outside moved off it', async () => {
    const el = await drawSelector('cold');
    radio(el, 'warm').click();
    await el.updateComplete;
    // Something else (an import, say) chooses Diva
    el.selected = 'diva';
    await el.updateComplete;
    expect(checkedKeys(el)).toEqual(['diva']);
    let chosen = '';
    el.addEventListener('select', e => { chosen = (e as CustomEvent<string>).detail; });
    radio(el, 'warm').click();
    expect(chosen).toBe('warm');
  });
});
