// CHART SETTINGS EXPORT: the chart's settings as a debugging snapshot
// (lib/state/chart_settings_export.ts).
import { describe, it, expect } from 'vitest';
import { chartSettingsFile } from '../../../../lib/state/chart_settings_export';
import { defaultConfig } from '../../../../lib/config/config_defaults';

const NOW = new Date('2026-12-10T12:00:00Z');
const PIE = { type: 'pie', title: 'Fruit' };

describe('chartSettingsFile', () => {
  it('says what it is, when it was made, and which chart it\'s from', () => {
    const file = chartSettingsFile(defaultConfig, defaultConfig, PIE, NOW);
    expect(file.format).toBe('paracharts-chart-settings');
    expect(file.version).toBe(1);
    expect(file.exported).toBe('2026-12-10T12:00:00.000Z');
    expect(file.chart).toEqual(PIE);
  });

  it('lists nothing as changed for a chart at the defaults', () => {
    expect(chartSettingsFile(defaultConfig, defaultConfig, PIE, NOW).changed).toEqual({});
  });

  it('lists each setting that differs from the defaults, by path', () => {
    const config = structuredClone(defaultConfig);
    config.type.pie.annularThickness = 0.4;
    config.chart.isShowPopups = !defaultConfig.chart.isShowPopups;
    expect(chartSettingsFile(config, defaultConfig, PIE, NOW).changed).toEqual({
      'type.pie.annularThickness': 0.4,
      'chart.isShowPopups': config.chart.isShowPopups,
    });
  });

  it('includes every setting, by path, changed or not', () => {
    const file = chartSettingsFile(defaultConfig, defaultConfig, PIE, NOW);
    expect(file.settings['type.pie.annularThickness']).toBe(defaultConfig.type.pie.annularThickness);
    expect(Object.keys(file.settings).length).toBeGreaterThan(100);
  });
});
