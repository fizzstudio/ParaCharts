import { describe, it, expect, beforeEach, vi } from 'vitest';
import { KeymapManager, HotkeyEvent } from '../../../../lib/state/keymap_manager';
import type { ActionMap } from '../../../../lib/state/action_map';

describe('KeymapManager', () => {
  const createManager = (actionMap?: Partial<ActionMap>) => new KeymapManager((actionMap ?? {}) as ActionMap);
  
  const expectDispatched = (manager: KeymapManager, key: string) => {
    const listener = vi.fn();
    manager.addEventListener('hotkeypress', listener);
    manager.onKeydown(key);
    return listener.mock.calls[0][0] as HotkeyEvent;
  };

  describe('HotkeyEvent', () => {
    it('should create event with properties', () => {
      const event = new HotkeyEvent('Enter', 'select', { foo: 'bar' });
      expect(event.key).toBe('Enter');
      expect(event.action).toBe('select');
      expect(event.args).toEqual({ foo: 'bar' });
      expect(event.type).toBe('hotkeypress');
      expect(event.bubbles).toBe(true);
      expect(event.cancelable).toBe(true);
      expect(event.composed).toBe(true);
    });
  });

  describe('constructor and bulk registration', () => {
    it('should register hotkeys from action map', () => {
      const manager = createManager({
        select: { label: 'Select', hotkeys: ['Enter', ' '] },
        move: { label: 'Move', hotkeys: [{ keyID: 'ArrowLeft', args: { direction: 'left' } }] }
      });
      
      expect(manager.onKeydown('Enter')).toBe(true);
      expect(manager.onKeydown(' ')).toBe(true);
      expect(manager.onKeydown('ArrowLeft')).toBe(true);
      expect(manager.onKeydown('unknown')).toBe(false);
    });
  });

  describe('registerHotkey', () => {
    let manager: KeymapManager;

    beforeEach(() => {
      manager = createManager();
    });

    it('should register various key types', () => {
      manager.registerHotkey('a', 'letter');
      manager.registerHotkey('Enter', 'special');
      manager.registerHotkey('ArrowLeft', 'arrow');
      manager.registerHotkey('Alt+q', 'altMod');
      manager.registerHotkey('Ctrl+Shift+Tab', 'multiMod');
      
      expect(manager.onKeydown('a')).toBe(true);
      expect(manager.onKeydown('Enter')).toBe(true);
      expect(manager.onKeydown('ArrowLeft')).toBe(true);
      expect(manager.onKeydown('Alt+q')).toBe(true);
      expect(manager.onKeydown('Ctrl+Shift+Tab')).toBe(true);
    });

    it('should pass through arguments', () => {
      manager.registerHotkey({ keyID: 'ArrowRight', args: { direction: 'right', steps: 2 } }, 'move');
      
      const event = expectDispatched(manager, 'ArrowRight');
      expect(event.args).toEqual({ direction: 'right', steps: 2 });
    });

    // Key IDs are normalized and letters are lowercased, so 'A' is the same
    // key as 'a'; an uppercase-letter case would test nothing
    it('should auto-register Shift+ for letters only', () => {
      manager.registerHotkey('a', 'action');
      manager.registerHotkey('1', 'number');
      manager.registerHotkey('Enter', 'enter');

      expect(manager.onKeydown('Shift+a')).toBe(true);
      expect(manager.onKeydown('Shift+1')).toBe(false);
      expect(manager.onKeydown('Shift+Enter')).toBe(false);
    });

    it('treats letters case-insensitively: Shift must be written', () => {
      manager.registerHotkey('A', 'action');
      expect(expectDispatched(manager, 'a').action).toBe('action');
    });

    it('keeps an explicit Shift+letter binding over the implicit one', () => {
      manager.registerHotkey('Shift+g', 'shifted');
      manager.registerHotkey('g', 'plain');
      expect(expectDispatched(manager, 'Shift+g').action).toBe('shifted');
      expect(expectDispatched(manager, 'g').action).toBe('plain');
    });

    it('normalizes key IDs: aliases, modifier order, shifted punctuation', () => {
      manager.registerHotkey('shift+alt+left', 'jump');
      manager.registerHotkey('Shift+{', 'min');
      manager.registerHotkey('cmd+esc', 'meta');
      expect(expectDispatched(manager, 'Alt+Shift+arrowleft').action).toBe('jump');
      expect(expectDispatched(manager, 'Shift+[').action).toBe('min');
      expect(expectDispatched(manager, 'Meta+escape').action).toBe('meta');
    });

    it('skips a key ID it can\'t read', () => {
      manager.registerHotkey('Hyper+a', 'bad');
      expect(manager.onKeydown('a')).toBe(false);
      expect(manager.keysForAction('bad')).toEqual([]);
    });

    it('lists the keys bound to an action, without implicit Shift+letter keys', () => {
      manager.registerHotkey({ keyID: 'ArrowLeft', args: { direction: 'left' } }, 'move');
      manager.registerHotkey({ keyID: 'ArrowRight', args: { direction: 'right' } }, 'move');
      manager.registerHotkey('s', 'sonify');
      expect(manager.keysForAction('move')).toEqual([
        { keyId: 'arrowleft', args: { direction: 'left' } },
        { keyId: 'arrowright', args: { direction: 'right' } },
      ]);
      expect(manager.keysForAction('sonify')).toEqual([{ keyId: 's', args: undefined }]);
      // A key taken over by another action is no longer listed for the first
      manager.registerHotkey('s', 'other');
      expect(manager.keysForAction('sonify')).toEqual([]);
    });

    it('should override existing registrations', () => {
      manager.registerHotkey('a', 'first');
      manager.registerHotkey('a', 'second');
      
      const event = expectDispatched(manager, 'a');
      expect(event.action).toBe('second');
    });
  });


  describe('onKeydown and event dispatching', () => {
    let manager: KeymapManager;

    beforeEach(() => {
      manager = createManager({
        select: { label: 'Select', hotkeys: ['Enter'] },
        move: { label: 'Move', hotkeys: [{ keyID: 'ArrowLeft', args: { direction: 'left' } }] }
      });
    });

    it('should return true/false and dispatch events', () => {
      const listener = vi.fn();
      manager.addEventListener('hotkeypress', listener);
      
      expect(manager.onKeydown('Enter')).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      
      expect(manager.onKeydown('unknown')).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('should dispatch correct event properties', () => {
      const event = expectDispatched(manager, 'ArrowLeft');
      expect(event.action).toBe('move');
      expect(event.key).toBe('ArrowLeft');
      expect(event.args).toEqual({ direction: 'left' });
    });

    it('should support multiple listeners and removeEventListener', () => {
      const listener1 = vi.fn();
      const listener2 = vi.fn();
      
      manager.addEventListener('hotkeypress', listener1);
      manager.addEventListener('hotkeypress', listener2);
      manager.onKeydown('Enter');
      expect(listener1).toHaveBeenCalled();
      expect(listener2).toHaveBeenCalled();
      
      manager.removeEventListener('hotkeypress', listener1);
      listener1.mockClear();
      listener2.mockClear();
      manager.onKeydown('Enter');
      expect(listener1).not.toHaveBeenCalled();
      expect(listener2).toHaveBeenCalled();
    });
  });

  describe('overlay of the user\'s keys', () => {
    // A small action map: a plain key, keys with arguments, and a letter
    // (for the implicit Shift+letter)
    const defaults = {
      select: { label: 'Select', hotkeys: ['Enter'] },
      move: { label: 'Move', hotkeys: [
        { keyID: 'ArrowLeft', args: { direction: 'left' } },
        { keyID: 'ArrowRight', args: { direction: 'right' } },
      ] },
      toggleSonificationMode: { label: 'Sonify', hotkeys: ['s'] },
    };

    it('replaces only the listed actions\' keys, and an empty overlay restores the defaults', () => {
      const manager = createManager(defaults as Partial<ActionMap>);
      manager.setOverlay({ select: ['Ctrl+Enter'] });
      expect(manager.onKeydown('Enter')).toBe(false);
      expect(expectDispatched(manager, 'Ctrl+Enter').action).toBe('select');
      expect(expectDispatched(manager, 'ArrowLeft').action).toBe('move');
      expect(manager.isCustomized('select')).toBe(true);
      expect(manager.isCustomized('move')).toBe(false);
      manager.setOverlay({});
      expect(expectDispatched(manager, 'Enter').action).toBe('select');
      expect(manager.onKeydown('Ctrl+Enter')).toBe(false);
    });

    it('keeps arguments, and can leave an action with no keys', () => {
      const manager = createManager(defaults as Partial<ActionMap>);
      manager.setOverlay({
        move: [{ keyID: 'a', args: { direction: 'left' } }],
        toggleSonificationMode: [],
      });
      expect(expectDispatched(manager, 'a').args).toEqual({ direction: 'left' });
      expect(manager.onKeydown('ArrowRight')).toBe(false);
      expect(manager.onKeydown('s')).toBe(false);
      expect(manager.keysForAction('toggleSonificationMode')).toEqual([]);
    });

    it('still knows the defaults, and which action a key belongs to', () => {
      const manager = createManager(defaults as Partial<ActionMap>);
      manager.setOverlay({ select: ['Ctrl+Enter'] });
      expect(manager.defaultKeysForAction('select')).toEqual([{ keyId: 'enter', args: undefined }]);
      expect(manager.actionForKey('Ctrl+Enter')).toEqual({ action: 'select', args: undefined });
      expect(manager.actionForKey('Shift+s')).toEqual({ action: 'toggleSonificationMode', args: undefined });
      expect(manager.actionForKey('z')).toBeUndefined();
    });
  });

  describe('integration scenarios', () => {
    it('should handle navigation sequence with mixed keys', () => {
      const manager = createManager({
        move: {
          label: 'Move',
          hotkeys: [
            { keyID: 'ArrowLeft', args: { direction: 'left' } },
            { keyID: 'ArrowRight', args: { direction: 'right' } }
          ]
        },
        select: { label: 'Select', hotkeys: ['Enter'] },
        goFirst: { label: 'Go First', hotkeys: ['Home'] }
      });
      
      const events: HotkeyEvent[] = [];
      manager.addEventListener('hotkeypress', (e) => events.push(e as HotkeyEvent));
      
      manager.onKeydown('Home');
      manager.onKeydown('ArrowRight');
      manager.onKeydown('Enter');
      
      expect(events).toHaveLength(3);
      expect(events[0].action).toBe('goFirst');
      expect(events[1].action).toBe('move');
      expect(events[1].args?.direction).toBe('right');
      expect(events[2].action).toBe('select');
    });
  });
});
