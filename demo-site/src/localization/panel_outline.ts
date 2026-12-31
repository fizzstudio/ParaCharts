// WHERE THE CONTROL PANEL'S TEXT IS: every tab, and the buttons, dialogs, and
// choices in it, nested as they are on screen. What a dialog's settings say
// comes from the settings themselves, so a new one is listed on its own.
//
// A text that's in two places is listed in both (see placesWithSameText()).
import { configMetadata } from '../../../lib/config/config_metadata';
import { type ControlPanelTab } from '../../../lib/control_panel/control_panel';
import { choicePath } from '../../../lib/l10n/l10n';
import { englishAt, stringsUnder } from './controls';

export interface PanelNode {
  /** Unlike `path`, different for each place */
  key: string;
  /** Its text, in the language files; a group that has none has a title */
  path?: string;
  title?: string;
  /** When it's said, or what it's for, if the text doesn't make that clear */
  when?: string;
  tab?: ControlPanelTab;
  children: PanelNode[];
}

type Draft = Omit<PanelNode, 'key' | 'children'> & { children: Draft[] };

/** A path in full: most are in cpanel.tabs, which the lists below leave out */
const fullPath = (path: string) =>
  /^(cpanel|messages|keys|labels)(\.|$)/.test(path) ? path : `cpanel.tabs.${path}`;

const text = (path: string, ...children: Draft[]): Draft => ({ path: fullPath(path), children });
const texts = (group: string, names: string): Draft[] =>
  names.split(' ').map((name) => text(`${group}.${name}`));
const group = (title: string, ...children: Draft[]): Draft => ({ title, children });

/** A dialog, or anything else with a lot in it: each text once */
function dialog(titlePath: string, ...children: Draft[]): Draft {
  const seen = new Set<string>([fullPath(titlePath)]);
  return text(titlePath, ...children.filter(({ path }) => {
    if (path === undefined) return true;
    if (seen.has(path)) return false;
    seen.add(path);
    return true;
  }));
}

/** The settings shown in these parts of the panel, each followed by its choices */
function settings(...views: string[]): Draft[] {
  return Object.values(configMetadata)
    .flatMap((family) => Object.values(family?.settings ?? {}))
    .filter((setting) => setting !== undefined)
    .filter(({ label, parentView }) =>
      label && parentView && views.includes(parentView.replace('controlPanel.tabs.', '')))
    .flatMap(({ label, controlOptions }) => {
      const { options = [], buttons = {} } = (controlOptions ?? {}) as {
        options?: string[]; buttons?: Record<string, { label: string; title?: string }>;
      };
      const choices = [...options, ...Object.values(buttons).flatMap((button) =>
        [button.label, ...(button.title ? [button.title] : [])])];
      return [text(label!), ...choices.flatMap(choice)];
    });
}

/** A choice, unless it's one that isn't translated, such as a font */
const choice = (english: string): Draft[] =>
  englishAt(choicePath(english)) === undefined ? [] : [text(choicePath(english))];

/** Everything in a part of the language file, for text that isn't a setting's */
const everything = (path: string): Draft[] => stringsUnder(fullPath(path)).map((name) => text(name));

/** A group of messages, each with when it's used: its own note in `notes`, else `when` */
const messages = (title: string, path: string, when: string, notes: Record<string, string> = {}): Draft =>
  group(title, ...everything(path).map((draft) => ({
    ...draft, when: notes[draft.path!.slice(path.length + 1).split('.')[0]] ?? when,
  })));

/** The built-in palettes that have a word for a name: on a card, then in full */
const PALETTE_NAMES = ['Warm', 'warm hues (color-blind safe)', 'Cold', 'cold hues (color-blind safe)',
  'Rainbow', 'rainbow (color-blind safe)', 'Semantic', 'semantic colors', 'Pattern',
  'Low-Vis', 'low-vision', 'Custom', 'Custom palette'];

const OUTLINE: Draft[] = [
  {
    ...text('description.title',
      text('description.captions_and_descriptions',
        dialog('chart.caption_dialog.title',
          ...settings('description.caption.dialog'),
          text('audio.captions_dialog.preview'),
          ...everything('chart.caption_dialog'))),
      text('description.history', text('description.history_title'))),
    tab: 'captions',
  },
  {
    ...text('annotations.title',
      ...texts('annotations', 'add_annotation add_hint datapoint annotation_text ok save cancel edit delete'),
      text('annotations.confirm_delete', text('annotations.confirm_cancel')),
      text('annotations.show_all_annotations'),
      text('annotations.marker_settings',
        dialog('chart.marker_dialog.title',
          ...settings('chart.marker.lines'), ...settings('chart.marker.dialog'), ...everything('chart.marker_dialog'))),
      text('annotations.advanced',
        dialog('annotations.line_break_title',
          ...texts('annotations', 'add_line_breaks remove_line_breaks show_annotations')))),
    tab: 'notes',
  },
  {
    ...text('data.title',
      ...texts('data', 'data_table jim_title'),
      text('data.source', dialog('data.source_dialog.title', ...everything('data.source_dialog'))),
      text('data.sparkbraille',
        text('cpanel.gear.sparkbraille'),
        dialog('chart.sparkbraille_dialog.title', ...settings('chart.sparkbraille.dialog'))),
      text('data.save', ...texts('data', 'save_data save_chart'))),
    tab: 'data',
  },
  {
    ...text('colors.title',
      text('chart.chart_style',
        ...texts('chart', 'style_standard style_minimal style_sketchbook style_author style_as_authored style_mine'),
        text('cpanel.gear.style'),
        dialog('chart.style_dialog.title',
          ...everything('chart.style_dialog'), ...everything('chart.minimal_dialog'),
          dialog('chart.sketching_dialog.title', ...settings('chart.sketching.dialog')))),
      ...settings('color.colorPrefs.dialog'),
      text('colors.color_preferences',
        dialog('colors.color_dialog.title',
          ...settings('color.colorPrefs.dialog'),
          ...texts('colors.color_dialog', 'palettes light_palette dark_palette same_as_light contrast'),
          ...['System', 'Lower', 'Normal', 'Higher', 'Custom'].flatMap(choice),
          ...everything('colors.color_dialog'),
          group('Names of colors', ...everything('colors.color_names')))),
      text('colors.highlights',
        dialog('colors.highlight_dialog.title',
          ...settings('color.highlight.dialog.visited', 'color.highlight.dialog.series', 'color.highlight.dialog.focus'),
          ...everything('colors.highlight_dialog'))),
      text('colors.cvd_colors',
        ...['Normal', 'Trichromat color vision', 'Deutan', 'Green-red color blindness', 'Protan',
          'Red-green color blindness', 'Tritan', 'Blue-yellow color blindness', 'Gray',
          'Grayscale printing or achromotopsia'].flatMap(choice)),
      text('colors.palette_group',
        text('colors.brand_palette'),
        ...PALETTE_NAMES.flatMap(choice),
        text('colors.custom_palette',
          dialog('colors.custom_palette_dialog.title', ...everything('colors.custom_palette_dialog'))))),
    tab: 'colors',
  },
  {
    ...text('audio.title',
      text('audio.self_voicing',
        text('cpanel.gear.voices'),
        dialog('audio.voices_dialog.title',
          ...settings('audio.voices.dialog'), ...everything('audio.voices_dialog'))),
      text('audio.speech_rate'),
      text('controls.custom_language',
        text('cpanel.gear.language'),
        dialog('controls.language_dialog.title', ...everything('controls.language_dialog'))),
      text('audio.tour_guide',
        text('cpanel.gear.tour_guide'),
        dialog('audio.guide_dialog.title',
          ...settings('audio.guide.dialog'), ...everything('audio.guide_dialog'))),
      text('audio.sonification',
        text('cpanel.gear.sonification'),
        dialog('audio.soni_dialog.title', ...settings('audio.sonification.dialog')))),
    tab: 'audio',
  },
  {
    ...text('chart.title',
      text('chart.size', ...texts('chart', 'width height')),
      text('chart.y_axis', ...texts('chart', 'min min_y max max_y min_too_high max_too_low')),
      text('chart.axes_and_grid',
        dialog('chart.axes_dialog.title', ...everything('chart.axes_dialog'))),
      text('chart.spacing',
        dialog('chart.spacing_dialog.title', ...everything('chart.spacing_dialog'))),
      text('chart.chart_type_settings_for',
        text('chart.chart_type_settings'),
        dialog('chart.chart_type_dialog.title_for',
          text('chart.chart_type_dialog.title'),
          text('chart.symbols',
            text('cpanel.gear.symbols'),
            dialog('chart.symbols_dialog.title', ...settings('chart.symbols.dialog'))),
          ...settings('chart.chart'),
          text('chart.pastry_labels', ...settings('chart.chart.labels'))),
        group('The names that go in {type}', ...everything('chart.chart_type_names'))),
      text('chart.popups',
        text('cpanel.gear.popups'),
        dialog('chart.popup_dialog.title',
          ...settings('chart.dialog.popups'), ...everything('chart.popup_dialog'))),
      text('chart.crosshair',
        text('cpanel.gear.crosshair'),
        dialog('chart.crosshair_dialog.title', ...settings('chart.dialog.crosshair'))),
      text('chart.legend',
        text('cpanel.gear.legend'),
        dialog('chart.legend_dialog.title',
          ...settings('chart.legend.dialog'), ...everything('chart.legend_dialog'))),
      text('controls.dyslexia_mode',
        text('cpanel.gear.dyslexia'),
        dialog('controls.dyslexia_dialog.title',
          text('controls.dyslexia_dialog.intro'), ...settings('controls.dyslexia.dialog'))),
      text('colors.low_vision',
        text('cpanel.gear.low_vision'),
        dialog('colors.low_vision_dialog.title',
          text('colors.low_vision_dialog.theme'),
          ...['Auto', 'Light', 'Dark'].flatMap(choice),
          text('colors.low_vision_dialog.contrast'),
          ...['System', 'Lower', 'Normal', 'Higher', 'Custom'].flatMap(choice),
          ...everything('colors.low_vision_dialog'))),
      text('chart.tactile_mode',
        text('cpanel.gear.tactile'),
        dialog('chart.tactile_dialog.title', ...settings('chart.tactile.dialog'))),
      text('chart.text',
        dialog('chart.text_dialog.title',
          ...settings('chart.text.dialog.chart', 'chart.text.dialog.caption'),
          ...everything('chart.text_dialog')))),
    tab: 'chart',
  },
  {
    ...text('controls.title',
      text('controls.fullscreen'),
      text('controls.animation',
        text('cpanel.gear.animation'),
        dialog('controls.anim_dialog.title', ...settings('controls.dialog.animation'))),
      text('controls.control_panel',
        dialog('controls.control_panel_dialog.title',
          text('controls.advanced_dialog.theme_colors'),
          ...settings('controls.dialog.theme', 'controls.dialog.tabLabels', 'controls.dialog.branding'))),
      text('controls.preferences',
        dialog('controls.advanced_dialog.title',
          ...everything('controls.advanced_dialog').filter(({ path }) =>
            !/theme_|tab_label|plain_tabs|fizz_|_visible$/.test(path!)),
          dialog('controls.import_dialog.title', ...everything('controls.import_dialog')),
          dialog('controls.reset_dialog.title', ...everything('controls.reset_dialog')))),
      text('controls.keyboard_controls',
        dialog('controls.keys_dialog.title',
          ...everything('controls.keys_dialog').filter(({ path }) =>
            !/keys_dialog\.(groups|actions|args|conflict_dialog|keywords|presets)\./.test(path!)),
          group('Groups of actions', ...everything('controls.keys_dialog.groups')),
          group('Actions', ...everything('controls.keys_dialog.actions')),
          group('Directions, and other details of an action', ...everything('controls.keys_dialog.args')),
          group('Screen readers', ...everything('controls.keys_dialog.presets')),
          dialog('controls.keys_dialog.conflict_dialog.title', ...everything('controls.keys_dialog.conflict_dialog')),
          group('Names of keys', ...everything('keys')),
          group('Words that find an action, when someone searches', ...everything('controls.keys_dialog.keywords')))),
      text('controls.help',
        dialog('controls.help_dialog.title', ...everything('controls.help_dialog')))),
    tab: 'controls',
  },
  group('The panel itself', ...everything('cpanel.panel')),
  group('Everywhere in the panel', ...everything('cpanel.dialogs'), ...everything('cpanel.footer')),
  group('System messages',
    { ...text('messages.no_further'), when: 'When a reader keeps pressing an arrow key at the end of the line' },
    { ...text('messages.no_selection'), when: 'When a reader clears the data points they selected' },
    { ...text('messages.version'), when: 'When a reader asks which version of ParaCharts this is' },
    // The groups of messages are below
    ...everything('messages').filter(({ path }) =>
      !/no_further|no_selection|version/.test(path!) && path!.split('.').length === 2),
    ...everything('cpanel.announce')),
  group('Exploring the chart',
    messages('The chart\'s name, for screen readers', 'messages.chart', 'When a screen reader reaches the chart', {
      loading: 'While the chart is loading',
      press_tab: 'Just before the chart',
    }),
    messages('Moving through the chart', 'messages.visit', 'When a reader moves to this part of a chart', {
      record: 'When a reader moves to all the points at one place, such as a year',
      stack: 'When a reader moves to a stack in a stacked bar chart',
      annotations: 'After a data point that has annotations',
      all_series: 'When a reader moves to all the lines, or other series, together',
      venn_other: 'In a Venn diagram, in place of a circle with no name',
    }),
    messages('Estimated and projected values', 'messages.status', 'When a reader moves to a value that\'s an estimate or a forecast; or, with {value}, in the data table, and in answers to what a reader asks (Q); or, with {text}, after an average, or another value for several points; or, with whole sentences, at the end of the chart\'s description'),
    messages('Thresholds', 'messages.threshold', 'In a data point\'s popup, on a chart with markers'),
    messages('Which values are above or below a threshold', 'messages.threshold_sides', 'In the caption and the chart\'s description; or, starting with "Above" or "Below", when a reader moves to a data point'),
    messages('The list of what a reader can ask', 'messages.query', 'When a reader asks what they\'re on (Q)', {
      point_in_series: 'What {point} is, in "Ask about {point}", if the chart has several lines or other series',
      questions: 'The button that shows and hides the questions. Q is the key for it',
    }),
    messages('Asking about a point', 'messages.explore', 'When a reader asks what they\'re on (Q)', {
      point: 'A data point: its name, such as a year, and its value',
      amount: 'A value, and what it counts: "200 visitors"',
      share_of_chart: 'In a pie or donut chart',
      share_of_series: 'In a pie or donut chart',
    }),
    messages('Comparing points', 'messages.compare', 'When a reader asks what they\'re on (Q)', {
      named_more: 'In a scatter plot, where {name} is what\'s compared, such as "Height", and {point} is a place on the chart',
      named_less: 'In a scatter plot, where {name} is what\'s compared, such as "Height", and {point} is a place on the chart',
      named_equal: 'In a scatter plot, where {name} is what\'s compared, such as "Height", and {point} is a place on the chart',
      percentage_points: 'How far apart two percentages are',
      change: 'How much a value changed, for {change} in the messages after this',
      next_growing: 'The next point is the future from where the reader is, even if its year has passed',
      next_shrinking: 'The next point is the future from where the reader is, even if its year has passed',
    }),
    messages('Summarizing points', 'messages.summarize', 'When a reader asks for a summary of a series, or of the points they selected. With {name}, in a scatter plot, where it\'s what\'s summarized, such as "Height"'),
    messages('Selecting points', 'messages.select', 'When a reader selects points, or clears them'),
    messages('Live updates', 'messages.live_update', 'When new data is added to a chart'),
    messages('Trends', 'messages.trend', 'In the note about a line\'s trends', {
      rising_trend: 'In a trend\'s popup',
      falling_trend: 'In a trend\'s popup',
      stable_trend: 'In a trend\'s popup',
      records: 'In the popup of a trend, or of a whole line',
    }),
    messages('Annotations', 'messages.annotation', 'In the list of annotations, in the Notes tab', {
      intersection: 'In the popup where two lines cross',
    })),
  messages('Labels added to the chart', 'labels', 'On a chart that counts its data', {
    count_of: 'On an axis of a histogram',
    datapoint_count: 'In a heat map',
  }),
];

/** Give every place a key of its own, from where it is */
const withKeys = (drafts: Draft[], parent = ''): PanelNode[] =>
  drafts.map((draft, index) => {
    const key = `${parent}${index}`;
    return { ...draft, key, children: withKeys(draft.children, `${key}-`) };
  });

export const PANEL_OUTLINE: readonly PanelNode[] = withKeys(OUTLINE);
