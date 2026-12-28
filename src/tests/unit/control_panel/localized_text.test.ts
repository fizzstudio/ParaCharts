// The Control Panel's text that used to be written in the code: the same
// English as before, and in another language
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'lit';
import { GlobalState } from '../../../../lib/state';
import { addControlsStrings } from '../../../../lib/l10n/l10n';
import { languageName } from '../../../../lib/components/aria_live/voices';
import { type MarkerSettingsDialog } from '../../../../lib/control_panel/dialogs/marker_dialog';
import { type ControlsPanel } from '../../../../lib/control_panel/tab_panels/controls';
// The elements themselves: a type import doesn't define them
import '../../../../lib/control_panel/dialogs/marker_dialog';
import '../../../../lib/control_panel/tab_panels/controls';
import '../../../../lib/components';
import '../../../../lib/ui';

const HELP = 'cpanel.tabs.controls.help_dialog';
const MARKERS = 'cpanel.tabs.chart.marker_dialog';
const GERMAN: Record<string, string> = {
  [`${HELP}.select`]: 'Datenpunkt auswählen',
  // The link isn't at the end here
  [`${HELP}.documentation`]: 'In der {link} steht mehr.',
  [`${MARKERS}.between`]: 'Unter {upper}, aber über {lower}',
  'cpanel.dialogs.ok': 'Fertig',
  'cpanel.dialogs.close': 'Schließen',
};

let language: 'en' | 'de' = 'en';
let globalState: GlobalState;
beforeEach(() => {
  language = 'en';
  globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  Object.defineProperty(globalState.l10n, '_language', { value: () => language });
  addControlsStrings('de', (path) => GERMAN[path]);
});
afterEach(() => {
  addControlsStrings('de', () => undefined);
  document.body.replaceChildren();
});

describe('Help', () => {
  function help(): string {
    const panel = document.createElement('para-controls-panel') as ControlsPanel;
    panel.globalState = globalState;
    (panel as any)._keysFor = (action: string) => action === 'select' ? ['Enter', 'Space', 'x'] : [];
    const page = document.createElement('div');
    render((panel as any)._getHelp(), page);
    return page.textContent!.replace(/\s+/g, ' ');
  }

  it('says what it did', () => {
    const text = help();
    expect(text).toMatch(/, or \S+: select current data point/);
    expect(text).toContain('Navigate using the arrow keys:');
    expect(text).toContain('For more details, visit the ParaCharts Documentation.');
  });

  it('follows the language, with the link where its sentence puts it', () => {
    language = 'de';
    const text = help();
    expect(text).toMatch(/ oder \S+: Datenpunkt auswählen/);
    expect(text).toContain('In der ParaCharts Documentation steht mehr.');
  });
});

describe('Marker Options', () => {
  function labels(...markers: [orientation: string, align: number, text?: string][]): string[] {
    const dialog = document.createElement('para-marker-settings-dialog') as MarkerSettingsDialog;
    dialog.globalState = globalState;
    globalState.paraState.thresholds.push(
      ...markers.map(([orientation, align, text]) => ({ orientation, align, text }) as any));
    dialog.createDialogContent();
    return (dialog as any).settingGroupLabels.map((label: any) => label.values[0]);
  }

  it('names the places between horizontal markers, without rounding them', () => {
    expect(labels(['horiz', 1234.5, 'High'], ['horiz', 1000.25]))
      .toEqual(['Above High: 1234.5', 'Above 1000.25 but below High: 1234.5', 'Below 1000.25']);
  });

  it('and vertical ones', () => {
    expect(labels(['vert', 1], ['vert', 5]))
      .toEqual(['Left of 1', 'Left of 5 but right of 1', 'Right of 5']);
  });

  it('and both', () => {
    expect(labels(['horiz', 9], ['horiz', 3], ['vert', 1], ['vert', 5])).toEqual([
      'Above 9. Left of 1', 'Above 9. Left of 5 but right of 1', 'Above 9. Right of 5',
      'Above 3 but below 9. Left of 1', 'Above 3 but below 9. Left of 5 but right of 1',
      'Above 3 but below 9. Right of 5',
      'Below 3. Left of 1', 'Below 3. Left of 5 but right of 1', 'Below 3. Right of 5',
    ]);
  });

  it('in another word order', () => {
    language = 'de';
    expect(labels(['horiz', 9], ['horiz', 3])[1]).toBe('Unter 9, aber über 3');
  });
});

describe('a dialog\'s buttons', () => {
  async function buttons() {
    const dialog = document.createElement('para-dialog') as any;
    dialog.globalState = globalState;
    document.body.append(dialog);
    await dialog.updateComplete;
    const box = dialog.shadowRoot.querySelector('fizz-dialog');
    await box.updateComplete;
    const overlay = box.shadowRoot.querySelector('fizz-overlay');
    await overlay.updateComplete;
    return [box.shadowRoot.querySelector('#ok').textContent.trim(),
      overlay.shadowRoot.querySelector('.close-x').getAttribute('aria-label')];
  }

  it('are in the controls language', async () => {
    expect(await buttons()).toEqual(['OK', 'Close']);
    language = 'de';
    expect(await buttons()).toEqual(['Fertig', 'Schließen']);
  });
});

describe('a voice\'s language', () => {
  it('is named in the controls language, with its place', () => {
    expect(languageName('en-GB-u-sd-gbsct', 'en', (place) => place)).toBe('British English (Scotland)');
    expect(languageName('en-GB-u-sd-gbsct', 'de', () => 'Schottland')).toMatch(/^Englisch.* \(Schottland\)$/);
  });
});
