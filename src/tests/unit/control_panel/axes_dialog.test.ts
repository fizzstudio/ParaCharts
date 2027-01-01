// AXES AND GRID OPTIONS: its value axis group (axis.valueLabels and the
// options that go with it). The options that have nothing to do for the
// labels chosen are disabled, charts with no value axis don't have the group,
// and Reset to defaults covers it. How: a real dialog, with its controls
// registered as the Chart tab does, and a real chart loaded from a manifest.
import { describe, it, expect, afterEach } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { AxesDialog } from '../../../../lib/control_panel/dialogs/axes_dialog';
import { configMetadata } from '../../../../lib/config/config_metadata';
import titanic from '../../../stories/percent/titanic.json';
import geyser from '../../../demo-data/scatter-manifest-geyser.json';

afterEach(() => {
  document.body.replaceChildren();
});

async function axesDialog(type: string, data: object = titanic) {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  const manifest: any = structuredClone(data);
  manifest.jim.datasets[0].representation.subtype = type;
  delete manifest.extensions;
  await paraState.setManifest(manifest);
  AxesDialog.registerControls(paraState);
  const dialog = document.createElement('para-axes-dialog') as AxesDialog;
  dialog.globalState = globalState;
  document.body.append(dialog);
  await dialog.updateComplete;
  const control = (name: string) => dialog.shadowRoot!.querySelector(`[id^="setting-"][id*="${name}" i]`) as any;
  /** Which of the three checkboxes are disabled */
  const disabled = async () => {
    await dialog.updateComplete;
    return ['isExtendedForLabels', 'isTickHiddenWithLabel', 'isLabelShownNearDatapoint']
      .filter(name => control(name).info.options?.disabled);
  };
  return { paraState, dialog, control, disabled };
}

describe('the value axis group', () => {
  it('disables the options that the labels chosen have no use for', async () => {
    const { paraState, control, disabled } = await axesDialog('column');
    expect(control('valueLabels').value).toBe('all');
    expect(await disabled()).toEqual(['isExtendedForLabels', 'isTickHiddenWithLabel', 'isLabelShownNearDatapoint']);
    paraState.updateConfig(draft => { draft.axis.valueLabels = 'ends'; });
    expect(await disabled()).toEqual(['isExtendedForLabels']);
    paraState.updateConfig(draft => { draft.axis.valueLabels = 'endsAndMiddle'; });
    expect(await disabled()).toEqual([]);
  });

  it('really disables the checkbox', async () => {
    const { paraState, dialog, control } = await axesDialog('column');
    const input = async () => {
      await dialog.updateComplete;
      await control('isTickHiddenWithLabel').updateComplete;
      return control('isTickHiddenWithLabel').shadowRoot.querySelector('input') as HTMLInputElement;
    };
    expect((await input()).disabled).toBe(true);
    paraState.updateConfig(draft => { draft.axis.valueLabels = 'ends'; });
    expect((await input()).disabled).toBe(false);
  });

  it("isn't there for a heat map", async () => {
    const { control } = await axesDialog('heatmap', geyser);
    expect(control('isDrawTitle')).not.toBeNull();
    expect(control('valueLabels')).toBeNull();
  });

  it('goes back to the defaults with the rest of the dialog', async () => {
    const { paraState, dialog } = await axesDialog('column');
    paraState.updateConfig(draft => {
      draft.axis.valueLabels = 'ends';
      draft.axis.isTickHiddenWithLabel = false;
      draft.axis.isLabelShownNearDatapoint = true;
    });
    (dialog as any)._resetToDefaults();
    const { valueLabels, isTickHiddenWithLabel, isLabelShownNearDatapoint } = paraState.config.axis;
    expect({ valueLabels, isTickHiddenWithLabel, isLabelShownNearDatapoint })
      .toEqual({ valueLabels: 'all', isTickHiddenWithLabel: true, isLabelShownNearDatapoint: false });
  });

  it('has text for every choice', () => {
    const { type, controlOptions } = configMetadata['axis'].settings.valueLabels as any;
    expect(controlOptions.options).toHaveLength(controlOptions.values.length);
    if (type) expect(type.match(/'(\w+)'/g).map((v: string) => v.slice(1, -1))).toEqual(controlOptions.values);
  });
});
