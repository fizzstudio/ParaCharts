// The query list: moving, choosing, closing, what's spoken, and where it goes
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../lib/parachart/parachart';
import type { QueryMenu } from '../../../../lib/components';
import { itemForKey, placeMenu } from '../../../../lib/query/menu_logic';
import { GlobalState } from '../../../../lib/state';

describe('which item a key moves to', () => {
  const labels = ['Compare', 'Describe', 'Source', 'Open Source Details', 'Open sport.example'];

  it('goes around with Up and Down, and to the ends with Home and End', () => {
    expect(['ArrowDown', 'ArrowUp', 'Home', 'End'].map(key => itemForKey(key, 0, labels))).toEqual([1, 4, 0, 4]);
    expect(['ArrowDown', 'ArrowUp'].map(key => itemForKey(key, 4, labels))).toEqual([0, 3]);
  });

  it('goes to the next item that starts with a letter, in any language', () => {
    expect(itemForKey('s', 0, labels)).toBe(2);
    expect(itemForKey('O', 3, labels)).toBe(4);
    expect(itemForKey('o', 4, labels)).toBe(3);
    expect(itemForKey('x', 0, labels)).toBeUndefined();
    expect(itemForKey('比', 0, ['説明', '比較'])).toBe(1);
  });

  it('leaves other keys alone', () => {
    expect([' ', 'Enter', 'Tab', 'Escape', 'Shift'].map(key => itemForKey(key, 0, labels))).toEqual(Array(5).fill(undefined));
  });
});

describe('where the list goes', () => {
  const area = { left: 100, top: 50, width: 600, height: 400 };
  const menu = { width: 150, height: 100 };
  const at = (left: number, top: number, width = 10, height = 10) => placeMenu({ left, top, width, height }, menu, area);

  it('is beside the point, and never over it', () => {
    expect(at(300, 200)).toEqual({ left: 322, top: 155 });
    // No room on the right
    expect(at(680, 200)).toEqual({ left: 518, top: 155 });
  });

  it('stays in the chart', () => {
    expect(at(300, 52).top).toBe(50);
    expect(at(300, 440).top).toBe(350);
  });

  it('is below or above a point that\'s as wide as the chart', () => {
    expect(at(100, 100, 600, 20)).toEqual({ left: 325, top: 132 });
    expect(at(100, 400, 600, 20)).toEqual({ left: 325, top: 288 });
  });

  it('is at the top, in the middle, for the whole chart', () => {
    expect(placeMenu(undefined, menu, area)).toEqual({ left: 325, top: 62 });
  });
});

describe('the list', () => {
  let menu: QueryMenu;
  const spoken: string[] = [];
  const returnFocus = vi.fn();
  const chosen: string[] = [];
  const items = ['Compare', 'Describe', 'Source'].map(label => ({ label, choose: () => chosen.push(label) }));
  const elements = () => [...menu.shadowRoot!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const focused = () => menu.shadowRoot!.activeElement?.textContent;
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    menu.shadowRoot!.activeElement!.dispatchEvent(event);
    return event;
  };

  beforeEach(async () => {
    const globalState = new GlobalState({});
    globalState.init();
    globalState.createParaState();
    menu = document.createElement('para-query-menu') as QueryMenu;
    menu.globalState = globalState;
    menu.speak = text => spoken.push(text);
    menu.returnFocus = returnFocus;
    document.body.append(menu);
    await menu.show('Ask about 2027', items);
  });
  afterEach(() => {
    menu.remove();
    spoken.length = chosen.length = 0;
    returnFocus.mockClear();
  });

  it('opens on its first item, named by its heading, and speaks both', () => {
    expect(menu.shadowRoot!.querySelector('[role="menu"]')!.getAttribute('aria-label')).toBe('Ask about 2027');
    expect(focused()).toBe('Compare');
    expect(spoken).toEqual(['Ask about 2027\r\nCompare']);
  });

  it('can open on another item, such as Compare when there\'s a selection', async () => {
    await menu.show('Ask about 2027 and 1 selected datapoint', items, undefined, 1);
    expect(focused()).toBe('Describe');
    expect(spoken.at(-1)).toBe('Ask about 2027 and 1 selected datapoint\r\nDescribe');
  });

  it('speaks each item as focus moves to it, and keeps the key from the chart', () => {
    expect(press('ArrowDown').defaultPrevented).toBe(true);
    press('s');
    expect(focused()).toBe('Source');
    expect(spoken.slice(1)).toEqual(['Describe', 'Source']);
    expect(press('x').defaultPrevented).toBe(false);
  });

  it('closes, returns focus, and only then answers', async () => {
    returnFocus.mockImplementationOnce(() => chosen.push('focus returned'));
    elements()[1].click();
    await menu.updateComplete;
    expect(chosen).toEqual(['focus returned', 'Describe']);
    expect(menu.isOpen).toBe(false);
    expect(elements()).toEqual([]);
  });

  it('closes with Escape, silent, with nothing chosen', async () => {
    press('Escape');
    await menu.updateComplete;
    expect(menu.isOpen).toBe(false);
    expect(spoken.at(-1)).toBe('');
    expect(returnFocus).toHaveBeenCalledOnce();
    expect(chosen).toEqual([]);
  });

  it('closes when focus goes elsewhere, and leaves it there', () => {
    elements()[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(menu.isOpen).toBe(false);
    expect(returnFocus).not.toHaveBeenCalled();
  });

  it('opens a page in a new tab, and Space chooses it too', async () => {
    await menu.show('From', [{ label: 'Open sport.example', url: 'https://sport.example/' }]);
    const [link] = elements();
    expect([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')])
      .toEqual(['https://sport.example/', '_blank', 'noopener noreferrer']);
    const click = vi.spyOn(link, 'click').mockImplementation(() => {});
    press(' ');
    expect(click).toHaveBeenCalledOnce();
  });
});
