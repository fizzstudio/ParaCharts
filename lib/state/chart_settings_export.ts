// CHART SETTINGS EXPORT: the chart's current settings as a file, for
// debugging. Control Panel Settings has a button that downloads it
// (advanced_controls_dialog.ts), so someone reporting a problem can send
// exactly how the chart was set up: the author's settings, the chart type's
// defaults, the user's preferences, and modes, all as they ended up.
//
// Unlike the preferences export (preference_manager.ts), it's not meant to
// be imported: it's a snapshot to read. It lists the settings that differ
// from ParaCharts' defaults first, since those are usually the ones that
// matter, then every setting.
//
// A pure function, with no browser or view code, so it can be unit-tested
// (src/tests/unit/state/chart_settings_export.test.ts).

import { SettingsManager } from './settings_manager';
import type { ConfigGroup } from '../config/config_types';

/** The exported file. */
export interface ChartSettingsFile {
  readonly format: 'paracharts-chart-settings';
  readonly version: 1;
  /** When it was exported, as an ISO 8601 date and time */
  readonly exported: string;
  readonly chart: {
    readonly type: string;
    readonly title: string;
  };
  /** Each setting whose value differs from ParaCharts' default, by path */
  readonly changed: Record<string, unknown>;
  /** Every setting, by path */
  readonly settings: Record<string, unknown>;
}

/**
 * The chart settings file for a chart.
 *
 * @param config - the chart's settings as they are now
 * @param defaults - ParaCharts' default settings (defaultConfig), to tell
 *   which have changed
 * @param chart - the chart's type and title
 * @param now - when it's exported; a parameter so tests can fix it
 */
export function chartSettingsFile(
  config: object,
  defaults: object,
  chart: { type: string; title: string },
  now: Date = new Date(),
): ChartSettingsFile {
  // Every setting by its dotted path (type.pie.annularThickness, …)
  const settings = SettingsManager.getAllSettings(config as ConfigGroup) as Record<string, unknown>;
  const defaultSettings = SettingsManager.getAllSettings(defaults as ConfigGroup) as Record<string, unknown>;
  const changed: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(settings)) {
    // Compared as JSON, so a list with the same contents counts as the
    // same; a setting the defaults don't have counts as changed
    if (JSON.stringify(value) !== JSON.stringify(defaultSettings[path])) {
      changed[path] = value;
    }
  }
  return {
    format: 'paracharts-chart-settings',
    version: 1,
    exported: now.toISOString(),
    chart: { type: chart.type, title: chart.title },
    changed,
    settings,
  };
}
