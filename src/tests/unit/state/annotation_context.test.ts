import { describe, expect, it } from 'vitest';
import { getAnnotationCreator, withAnnotationCreator } from '../../../../lib/state/annotation_context';
import { executeParaActions, parseAction } from '../../../../lib/paraactions/paraactions';

describe('annotation creator context', () => {
  it('defaults API calls to User and scopes application actions to ParaCharts', () => {
    const context = {};

    expect(getAnnotationCreator(context)).toBe('User');
    withAnnotationCreator(context, 'ParaCharts', () => {
      expect(getAnnotationCreator(context)).toBe('ParaCharts');
    });
    expect(getAnnotationCreator(context)).toBe('User');
  });

  it('restores the previous creator when nested scopes or callbacks fail', () => {
    const context = {};

    withAnnotationCreator(context, 'ParaCharts', () => {
      expect(() => withAnnotationCreator(context, 'User', () => {
        throw new Error('action failed');
      })).toThrow('action failed');
      expect(getAnnotationCreator(context)).toBe('ParaCharts');
    });
    expect(getAnnotationCreator(context)).toBe('User');
  });

  it('uses the requested creator while executing actions and defaults to User', () => {
    const creators: string[] = [];
    const api = {
      clearAllHighlights() {},
      clearVisited() {},
      clearSelected() {},
      recordCreator() {
        creators.push(getAnnotationCreator(api));
      }
    };
    const action = parseAction('recordCreator()')!;

    executeParaActions(action, api);
    executeParaActions(action, api, 'ParaCharts');

    expect(creators).toEqual(['User', 'ParaCharts']);
    expect(getAnnotationCreator(api)).toBe('User');
  });
});
