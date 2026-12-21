// MARKER OPTIONS: its group labels are rebuilt from scratch on each
// 'docView created' notice (MarkerSettingsDialog.createDialogContent()).
//
// Why: with no markers, it pushed the "No current markers" label and
// returned before clearing the old labels, so each notice (one per data
// load, from any chart on the page) added another copy, all shown at once;
// and a chart going from markers to none kept its old group labels too
// (found in review, 2026-12-20).
//
// How: a real Marker Options dialog, with its controls registered as the
// Annotations tab does, and markers stood in for by plain objects with what
// the labels are made from (orientation, position, text).
import { describe, it, expect, afterEach } from 'vitest';
import { GlobalState } from '../../../../lib/state';
import { MarkerSettingsDialog } from '../../../../lib/control_panel/dialogs/marker_dialog';
import { PAGE_NOTICE_EVENT } from '../../../../lib/common/page_notices';

afterEach(() => {
  document.body.replaceChildren();
});

/** A Marker Options dialog on the page, and its chart's state. */
function markerDialog() {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  MarkerSettingsDialog.registerControls(globalState.paraState);
  const dialog = document.createElement('para-marker-settings-dialog') as MarkerSettingsDialog;
  dialog.globalState = globalState;
  document.body.append(dialog);
  return { dialog, paraState: globalState.paraState };
}

/** A chart's 'docView created' notice, as it arrives on the page. */
function docViewCreated() {
  document.dispatchEvent(new CustomEvent(PAGE_NOTICE_EVENT, { detail: { key: 'docView created', value: null } }));
}

const labels = (dialog: MarkerSettingsDialog) => (dialog as any).settingGroupLabels as unknown[];

describe('Marker Options', () => {
  it('shows one "No current markers" label, however many notices arrive', () => {
    const { dialog } = markerDialog();
    // Before: three notices, three copies
    docViewCreated();
    docViewCreated();
    docViewCreated();
    expect(labels(dialog)).toHaveLength(1);
  });

  it('drops the old group labels when the chart goes from markers to none', () => {
    const { dialog, paraState } = markerDialog();
    // Two horizontal markers: three group labels (above, between, below)
    paraState.thresholds.push(
      { orientation: 'horiz', align: 10, text: 'High' } as any,
      { orientation: 'horiz', align: 5, text: 'Low' } as any);
    docViewCreated();
    expect(labels(dialog)).toHaveLength(3);
    // New data without markers. Before: the three old labels and an
    // empty-state label
    paraState.clearThresholds();
    docViewCreated();
    expect(labels(dialog)).toHaveLength(1);
  });
});
