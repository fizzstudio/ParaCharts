// LOW VISION MODE: which settings the mode sets while it's on, and their
// values, from its own settings (Low Vision Options: color.lowVision*,
// ui.lowVision*). ParaState puts them over everything else, the chart style
// and Dyslexia mode included, while the mode is on
// (ParaState._overlays()), so there's nothing to apply or put back: turning
// the mode off rebuilds the config without them, and a reset, an import, or
// a rebuild under the mode works them out again with the rest. A change the
// reader makes to one of them while the mode is on is saved as their own
// preference, and shows once the mode is off.
//
// The mode's other effects aren't settings it changes: the text scale
// (--chart-font-scale, set by ParaChart from ui.lowVisionFontScale), the
// thicker lines, gridlines, and focus ring (read where they're drawn),
// building a Minimal-based chart style as Standard (ParaState), and the
// announcement and stopping a running animation (ParaView). Kept apart from
// ParaState so it can be tested on a plain config.

import { SettingsManager } from './settings_manager';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/**
 * The settings low vision mode sets, and their values, from its own
 * settings in `config`:
 * - animation off, if ui.lowVisionDisableAnimations;
 * - fullscreen, if ui.lowVisionIsFullscreen;
 * - the low-vision palette, and no dark mode palette, which would win over
 *   it in dark mode (palette_choice.ts), if color.lowVisionColorPalette;
 * - vertical gridlines at 1px, if ui.lowVisionIsVertGridlines (low vision
 *   draws gridlines at least 3px anyway, AxisRule._gridStrokeWidth());
 * - every label on value axes, since ones that only appear on hover are hard
 *   to find when zoomed in;
 * - its theme (color.lowVisionThemeDefault), marked as a mode's default;
 * - its contrast (color.lowVisionContrastDefault), marked as a mode's
 *   default, with its level when it's custom; none when it's 'system'.
 */
export function lowVisionValues(config: ConfigGroup): [path: string, value: ConfigSetting][] {
  const get = (path: string) => SettingsManager.get(path, config);
  const values: [string, ConfigSetting][] = [];
  if (get('ui.lowVisionDisableAnimations')) values.push(['animation.isAnimationEnabled', false]);
  if (get('ui.lowVisionIsFullscreen')) values.push(['ui.isFullscreenEnabled', true]);
  if (get('color.lowVisionColorPalette')) {
    values.push(['color.colorPalette', 'low-vision'], ['color.darkPalette', '']);
  }
  if (get('ui.lowVisionIsVertGridlines')) values.push(['grid.vertStrokeWidth', '1']);
  values.push(['axis.valueLabels', 'all']);
  values.push(['color.themeMode', get('color.lowVisionThemeDefault')], ['color.themeSource', 'modeDefault']);
  const contrast = get('color.lowVisionContrastDefault');
  if (contrast !== 'system') {
    values.push(['color.contrastMode', contrast], ['color.contrastSource', 'modeDefault']);
    if (contrast === 'custom') values.push(['color.contrastLevel', get('color.lowVisionContrastLevel')]);
  }
  return values;
}

/** Whether a change to `path` changes what low vision mode sets */
export function isLowVisionOption(path: string): boolean {
  return /^(ui|color)\.lowVision/.test(path);
}
