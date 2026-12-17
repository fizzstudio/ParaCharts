// CUSTOM SETTING: reading `path: value` from the Advanced Settings dialog's
// Custom setting field (lib/control_panel/custom_setting.ts).
import { describe, it, expect } from 'vitest';
import { parseCustomSetting } from '../../../../lib/control_panel/custom_setting';
import type { ConfigGroup } from '../../../../lib/config/config_types';

const config = {
  axis: { vert: { line: { isDrawAxisLine: true, strokeWidth: 2 } } },
  chart: { fontWeight: '300', fontFamily: 'Atkinson Hyperlegible' },
} as unknown as ConfigGroup;

describe('parseCustomSetting', () => {
  it('reads a true/false setting', () => {
    expect(parseCustomSetting('axis.vert.line.isDrawAxisLine: false', config))
      .toEqual({ ok: true, path: 'axis.vert.line.isDrawAxisLine', value: false });
  });

  it('accepts = as well as :, and extra spaces', () => {
    expect(parseCustomSetting('  axis.vert.line.isDrawAxisLine =   true ', config))
      .toEqual({ ok: true, path: 'axis.vert.line.isDrawAxisLine', value: true });
  });

  it('reads a number', () => {
    expect(parseCustomSetting('axis.vert.line.strokeWidth: 0.5', config))
      .toEqual({ ok: true, path: 'axis.vert.line.strokeWidth', value: 0.5 });
  });

  it('reads text as typed, with or without quotes', () => {
    expect(parseCustomSetting('chart.fontFamily: Times New Roman', config))
      .toEqual({ ok: true, path: 'chart.fontFamily', value: 'Times New Roman' });
    expect(parseCustomSetting('chart.fontFamily: "Georgia"', config))
      .toEqual({ ok: true, path: 'chart.fontFamily', value: 'Georgia' });
    expect(parseCustomSetting("chart.fontFamily: 'Georgia'", config))
      .toEqual({ ok: true, path: 'chart.fontFamily', value: 'Georgia' });
  });

  it('keeps a number typed for a text setting as text', () => {
    expect(parseCustomSetting('chart.fontWeight: 300', config))
      .toEqual({ ok: true, path: 'chart.fontWeight', value: '300' });
  });

  it('rejects the wrong type', () => {
    expect(parseCustomSetting('axis.vert.line.isDrawAxisLine: no', config))
      .toEqual({ ok: false, error: 'type' });
    expect(parseCustomSetting('axis.vert.line.strokeWidth: wide', config))
      .toEqual({ ok: false, error: 'type' });
    expect(parseCustomSetting('axis.vert.line.strokeWidth: "2"', config))
      .toEqual({ ok: false, error: 'type' });
  });

  it('rejects a path that is not a setting, or is a group', () => {
    expect(parseCustomSetting('axis.vert.line.nope: 1', config)).toEqual({ ok: false, error: 'unknown' });
    expect(parseCustomSetting('axis.vert.line: 1', config)).toEqual({ ok: false, error: 'unknown' });
  });

  it('rejects text that is not path: value', () => {
    for (const text of ['', 'axis.vert.line.isDrawAxisLine', 'axis.vert.line.isDrawAxisLine:', 'isDrawAxisLine: false', ': false']) {
      expect(parseCustomSetting(text, config)).toEqual({ ok: false, error: 'format' });
    }
  });
});
