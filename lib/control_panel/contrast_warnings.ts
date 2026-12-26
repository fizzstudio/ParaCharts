// CONTRAST WARNINGS: the box at the bottom of a dialog that lists colors that
// are hard to see against the chart's background. Color Preference Options
// lists the colors the chart is drawn with (it was written there), and the
// Custom Palette dialog lists the palette's.

import { type ContrastWarning } from '../common/contrast';
import { type Localization } from '../l10n/l10n';
import warningIcon from '../assets/warning-icon.svg?raw';

import { html, css, nothing, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';

export const contrastWarningStyles = css`
  .contrast-warnings {
    margin-top: 0.5rem;
    padding: 0.4rem 0.6rem;
    background: #fff3cd;
    border: 1px solid #ffc107;
    border-radius: 0.25rem;
    font-size: 0.875em;
  }
  .contrast-warnings .warning-icon {
    display: inline-block;
    width: 1em;
    height: 1em;
    vertical-align: -0.15em;
    margin-right: 0.25em;
    color: orangered;
  }
  .contrast-warnings ul {
    margin: 0.25rem 0 0;
    padding-left: 1.2rem;
  }
  .color-swatch {
    display: inline-block;
    width: 0.9em;
    height: 0.9em;
    border-radius: 2px;
    border: 1px solid rgba(0,0,0,0.3);
    vertical-align: middle;
    margin-right: 0.25rem;
    flex-shrink: 0;
  }
  .series-label {
    display: inline-flex;
    align-items: center;
    gap: 0;
    vertical-align: -0.09em;
  }
`;

/** The box, or nothing if there are no warnings */
export function renderContrastWarnings(
  warnings: ContrastWarning[], l10n: Localization,
): TemplateResult | typeof nothing {
  if (!warnings.length) return nothing;

  const text = (key: string) => l10n.localize(`cpanel.tabs.colors.color_dialog.${key}`);
  const seen = new Set<string>();
  const unique = warnings.filter(w => {
    const key = `${w.role}:${w.fg}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return html`
    <div class="contrast-warnings" role="alert">
      <span class="warning-icon">${unsafeSVG(warningIcon)}</span> ${text('low_contrast')}
      <ul>
        ${unique.map(w => html`
          <li>
            ${w.role === 'series' ? html`
              <span class="series-label">
                <span class="color-swatch" style="background-color:${w.fg}"></span>${w.usedBy?.join(', ')}${w.colorName ? html` (${l10n.localizeColorName(w.colorName)})` : ''}
              </span>
            ` : text(`role_${w.role}`) ?? w.role}:
            ${l10n.message('cpanel.tabs.colors.color_dialog.wcag_ratio', { ratio: w.result.wcag.ratio.toFixed(1) })}
            ${w.result.wcag.AA ? '' : html`<em>${text('below_aa')}</em>`}
          </li>
        `)}
      </ul>
    </div>
  `;
}
