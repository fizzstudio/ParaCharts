// THE LOCALIZATION TOOL (demo-site/src/localization/): that a changed phrase
// reaches ChartSignal's descriptions, that the tool knows which phrases a
// description uses, and that no unsafe phrase gets through
import { beforeAll, describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelFromInlineManifest } from '@fizz/chartsignal-internal';
import {
  addToOutline, checkPhrase, childrenIn, examplesOf, isStillEnglish, LivePhrases, phrasesIn, placeRanges,
  problemsToFix, readMarks,
} from '../../../../demo-site/src/localization/phrases';
import {
  checkControlText, controlTextInUse, englishAt, placesWithSameText, refreshControls, stringsUnder,
  translationFor, withSharedTexts,
} from '../../../../demo-site/src/localization/controls';
import { PANEL_OUTLINE, type PanelNode } from '../../../../demo-site/src/localization/panel_outline';
import { type Description, descriptionsOf, englishPlural, phraseTable, pluralsMade, usePlurals } from '../../../../demo-site/src/localization/descriptions';
import { translationFile } from '../../../../demo-site/src/localization/download';
import { readTranslationFile, withFile } from '../../../../demo-site/src/localization/load';
import { keyFor, loadWork, mergeWork, saveWork } from '../../../../demo-site/src/localization/drafts';
import { earlierTexts } from '../../../../demo-site/src/localization/earlier';
import { checkTerm, termPlural, termsOf, withTerms } from '../../../../demo-site/src/localization/terms';
import { chartConfig, describedIn, LANGUAGE, languageFrom, nameOf, sharedBy, TAGS } from '../../../../demo-site/src/localization/language';
import { ParaState } from '../../../../lib/state/parastate';
import { clearSavedSettings } from '../../../../demo-site/src/reset_settings';

const DATA = resolve(__dirname, '../../../../demo-site/public/tools/localization/data/median-age.json');
const model = modelFromInlineManifest(JSON.parse(readFileSync(DATA, 'utf8')));

describe('checking a phrase', () => {
  const english = '@[highlightTitle]this ${type:string} shows </span>${topic:string#sp<}';

  it('accepts code that has moved, and another format', () => {
    expect(checkPhrase(english, '${topic:string#cap}: @[highlightTitle]zeigt ${type:string}</span>')).toEqual([]);
  });

  it('finds code that\'s missing, repeated, or new', () => {
    expect(checkPhrase(english, '@[highlightTitle]zeigt</span>${topic:string}${topic:string}${x:string}')).toEqual([
      '${type:string} is missing.', '${topic:string} is there too many times.', '${x:string} isn\'t in the English.',
    ]);
    expect(checkPhrase('a ${n:number}', 'ein ${n:string}')).toHaveLength(2);
    expect(checkPhrase('a', ' ')).toEqual(['It\'s empty.']);
  });

  it('finds highlights that don\'t end, or end first', () => {
    expect(checkPhrase('@[highlightTitle]a</span>', '@[highlightTitle]a')).toHaveLength(1);
    expect(checkPhrase('@[highlightTitle]a</span>', '</span>a@[highlightTitle]')).toHaveLength(1);
    expect(checkPhrase('${tag:Tag}a</span>', '${tag:Tag}b</span>')).toEqual([]);
  });

  it('refuses HTML, and actions the English doesn\'t have', () => {
    for (const unsafe of [
      '<img src=x onerror=alert(1)>', '<span data-action="x()">a</span>', 'a<b', 'a &lt;b', 'a > b',
      '@[highlightTitle]a</span>', '@[x', '${x', '${a:string#"><img>}', 'a\uE001b',
    ]) {
      expect(checkPhrase('a', unsafe), unsafe).not.toEqual([]);
    }
  });

  it('accepts every English phrase as its own translation', () => {
    const phrases = phrasesIn(phraseTable(model, 'en'));
    expect(phrases.size).toBeGreaterThan(200);
    for (const [id, text] of phrases) expect(checkPhrase(text, text), id).toEqual([]);
  });
});

describe('finding what isn\'t translated', () => {
  it('is what has the English\'s words, not what\'s only code', () => {
    expect(isStillEnglish('the time in ${timeUnits:CountNoun}', 'the time in ${timeUnits:CountNoun}')).toBe(true);
    expect(isStillEnglish('the time in ${timeUnits:CountNoun}', 'die Zeit in ${timeUnits:CountNoun}')).toBe(false);
    expect(isStillEnglish('${baseQuantity:string}${quals:List#sp<}', '${baseQuantity:string}${quals:List#sp<}')).toBe(false);
  });
});

describe('reading marks', () => {
  it('says where each phrase is, one inside another too', () => {
    expect(readMarks('\uE000the \uE001line\uF8FF rises\uF8FF.', ['A', 'B'])).toEqual({
      text: 'the line rises.',
      ranges: [{ id: 'A', start: 0, end: 14 }, { id: 'B', parent: 'A', start: 4, end: 8 }],
    });
  });
});

describe('placing phrases in the real text', () => {
  const place = (start: number, end: number, from: string, to: string) => {
    const range = placeRanges([{ id: 'A', start, end }], from, to)?.[0];
    return range && to.slice(range.start, range.end);
  };

  it('includes a plural ending, and moves what follows it', () => {
    expect(place(3, 9, '21 record along the axis.', '21 records along the axis.')).toBe('records');
    expect(place(10, 15, '21 record along the axis.', '21 records along the axis.')).toBe('along');
  });

  it('keeps spaces and punctuation at a phrase\'s edges as they are', () => {
    expect(place(4, 9, 'the line rises.', 'The line rises.')).toBe('line ');
    expect(place(9, 14, 'the line rises.', 'The line rises.')).toBe('rises');
  });

  it('gives up if the words don\'t match', () => {
    expect(place(0, 1, 'a b', 'a b c')).toBeUndefined();
  });
});

describe('changing ChartSignal\'s phrases', () => {
  const phrases = new LivePhrases(phraseTable(model, 'de'), pluralsMade(model, 'de'));
  usePlurals(model, 'de', (word) => phrases.pluralOf(word));
  let descriptions: Description[];
  let full: Description;
  beforeAll(async () => {
    // Most points have only their numbers, and no phrases
    descriptions = (await descriptionsOf(model)).filter(({ id }) => !id.startsWith('point-') || id.endsWith('-0'));
    full = descriptions[0];
  });
  const restore = () => phrases.set('TREND.RISES', phrases.original('TREND.RISES')!);

  it('changes the description, but not the English one, and can be undone', async () => {
    const before = await full.make('de');
    expect(before).toContain('Dieses');
    phrases.set('TREND.RISES', 'klettert');
    expect(await full.make('de')).toContain('klettert');
    expect(await full.make('en')).toContain('rises');
    restore();
    expect(await full.make('de')).toBe(before);
  });

  it('finds the phrases in every description, and where they are', async () => {
    for (const { id, make } of descriptions) {
      const { text, ranges, isPlaced } = await phrases.trace(() => make('de'));
      expect(text, id).not.toBe('');
      expect(text, id).not.toMatch(/[\uE000-\uF8FF]/);
      expect(ranges.length, id).toBeGreaterThan(0);
      expect(isPlaced, id).toBe(true);
    }
    const { text, ranges } = await phrases.trace(() => full.make('de'));
    const { start, end } = ranges.find(({ id }) => id === 'TREND.RISES')!;
    expect(text.slice(start, end)).toBe(phrases.get('TREND.RISES'));
  });

  it('uses the plural it\'s given, and not one made by English rules', async () => {
    const orientation = descriptions.find(({ id }) => id === 'orientation')!;
    expect(await orientation.make('de')).toContain('21 records');
    phrases.set('RECORD', 'Datenpunkt');
    phrases.set('RECORD#other', 'Datenpunkte');
    const { text, ranges, isPlaced } = await phrases.trace(() => orientation.make('de'));
    expect(text).toMatch(/21 Datenpunkte\b/);
    expect(isPlaced).toBe(true);
    const { start, end } = ranges.find(({ id }) => id === 'RECORD#other')!;
    expect(text.slice(start, end)).toBe('Datenpunkte');
    expect(await orientation.make('en')).toContain('21 records');

    // In the outline, it's part of its singular
    const outline = new Map<string, string | undefined>();
    addToOutline(outline, ranges);
    expect(childrenIn(outline, 'PLANE.CHART_LABEL')).toEqual(['RECORD']);
    for (const id of ['RECORD', 'RECORD#other']) phrases.set(id, phrases.original(id)!);
  });

  it('outlines which phrases are made of which, with each one once', async () => {
    const outline = new Map<string, string | undefined>();
    for (const { make } of descriptions) {
      addToOutline(outline, (await phrases.trace(() => make('de'))).ranges);
    }
    expect(childrenIn(outline, 'TREND.INITIAL_SEQUENCE')).toEqual(['TREND.SLOPE_VERB_PHRASE']);
    expect(childrenIn(outline, 'TREND.SLOPE_VERB_PHRASE')).toEqual(['TREND.FALLS', 'TREND.RISES']);

    // Every phrase can be reached from the top
    const listed: string[] = [];
    const list = (parent?: string) => {
      for (const id of childrenIn(outline, parent)) {
        listed.push(id);
        list(id);
      }
    };
    list();
    expect(listed.sort()).toEqual([...outline.keys()].sort());
  });

  it('shows phrases in real words, each wording once', async () => {
    const english = new LivePhrases(phraseTable(model, 'en'));
    const texts = [];
    for (const { make } of descriptions) texts.push(await english.trace(() => make('en')));
    expect(examplesOf('TOPIC.DIMENSIONED_BASE_QUANTITY', texts).map((text) => text.toLowerCase()))
      .toContain('the median age');
    expect(examplesOf('TREND.RISES', texts)).toEqual(['rises']);
    expect(examplesOf('TOPIC.LOCATION_PREPOSITIONAL_PHRASE', texts)).toEqual(['in Vietnam']);
    expect(examplesOf('COPULA', texts)).toEqual([]);
  });

  it('leaves no marks behind if a description fails', async () => {
    let calls = 0;
    const failsWhenMarked = async () => {
      if (++calls === 2) throw new Error('no');
      return '';
    };
    await expect(phrases.trace(failsWhenMarked)).rejects.toThrow('no');
    expect(await full.make('de')).not.toMatch(/[\uE000-\uF8FF]/);
  });

  it('refuses a name that isn\'t a phrase', () => {
    expect(() => phrases.set('TREND.NOPE', 'x')).toThrow(/TREND.NOPE/);
  });
});

describe('the language being translated', () => {
  it('is the one in the page\'s address, if it\'s in the menu', () => {
    expect(languageFrom('?language=es-MX')).toBe('es-MX');
    // Links without a region still work
    expect(languageFrom('?language=es')).toBe('es-419');
    expect(languageFrom('?language=fr')).toBe('fr-FR');
    for (const search of ['', '?language=xx', '?language=constructor', '?language=%3Cb%3E']) {
      expect(languageFrom(search), search).toBe('de');
    }
  });

  it('has a code the browser knows, for every one in the menu', () => {
    expect(Intl.getCanonicalLocales([...TAGS])).toEqual(TAGS);
    expect(TAGS).toEqual(expect.arrayContaining(['de', 'fr-CA', 'pt-BR', 'zh-Hans', 'en-US', 'en-GB', 'en-CA', 'en-AU']));
    expect([nameOf('de'), nameOf('en-GB')]).toEqual(['German', 'English (UK)']);
  });

  it('is described by ChartSignal in every kind of Spanish and English, and not yet in most languages', () => {
    expect(TAGS.filter((tag) => !describedIn(tag)))
      .toEqual(['nl', 'fr-FR', 'fr-CA', 'it', 'ja', 'zh-Hans', 'pl', 'pt-BR', 'pt-PT']);
    expect(describedIn('es-419')).toBe('es');
    expect(describedIn('en-GB')).toBe('en');
    expect(describedIn('es-ES')).toBe('es');
  });

  it('starts from Latin American Spanish, everywhere but Spain', () => {
    const own = TAGS.filter((tag) => !sharedBy(tag));
    expect(own.filter((tag) => tag.startsWith('es'))).toEqual(['es-419', 'es-ES']);
    expect(TAGS.filter(sharedBy)).toHaveLength(20);
    for (const tag of ['es-MX', 'es-GT', 'es-AR', 'es-PR', 'es-US']) expect(sharedBy(tag)).toBe('es-419');
    // The US has a kind of English, too
    expect([nameOf('es-US'), nameOf('en-US'), sharedBy('en-US')]).toEqual(['Spanish (US)', 'English (US)', undefined]);
  });

  it('is the chart\'s too, whatever the browser\'s is', () => {
    const store = new ParaState();
    store.setPageSettings(chartConfig(LANGUAGE) as never);
    expect(store.languages).toMatchObject({ descriptions: 'de', controls: 'de' });
  });

  it('isn\'t written into the page', () => {
    const page = readFileSync('demo-site/tools/localization/index.html', 'utf8');
    expect(page).not.toMatch(/config=|German/);
  });
});

describe('Spanish descriptions', () => {
  it('use the translator\'s plural, and leave English plurals alone', async () => {
    const phrases = new LivePhrases(phraseTable(model, 'es'), pluralsMade(model, 'es'));
    usePlurals(model, 'es', (word) => phrases.pluralOf(word));
    const orientation = (await descriptionsOf(model)).find(({ id }) => id === 'orientation')!;
    expect(await orientation.make('es')).toContain('21 registros');
    phrases.set('RECORD#other', 'puntos de datos');
    expect(await orientation.make('es')).toContain('21 puntos de datos');
    expect(await orientation.make('en')).toContain('21 records');
    phrases.set('RECORD#other', 'registros');
  });

  // Some of ChartSignal's Spanish has no highlights
  it('can be fixed without adding code that was already missing', () => {
    const english = '@[highlightAllSeries]the lines</span>';
    expect(problemsToFix(english, 'las líneas', 'las rayas')).toEqual([]);
    expect(problemsToFix(english, 'las líneas', '@[highlightAllSeries]las rayas</span>')).toEqual([]);
    expect(problemsToFix(english, english, 'las rayas')).toHaveLength(1);
    expect(problemsToFix(english, 'las líneas', '@[other]las rayas</span>')).toHaveLength(1);
    expect(problemsToFix(english, 'las líneas', '<b>las rayas</b>')).not.toEqual([]);
    expect(problemsToFix(english, 'las líneas', '')).toHaveLength(1);
  });
});

describe('translations from before this tool', () => {
  it('are there for Spanish and Japanese, and every one can be used', () => {
    expect(Object.keys(earlierTexts('es-MX')).length).toBeGreaterThan(100);
    for (const tag of ['es-ES', 'es-GT']) expect(earlierTexts(tag)).toEqual(earlierTexts('es-MX'));
    expect(Object.keys(earlierTexts('ja')).length).toBeGreaterThan(150);
    expect(earlierTexts('fr')).toEqual({});
    for (const language of ['es-MX', 'ja']) {
      for (const [path, text] of Object.entries(earlierTexts(language))) {
        expect(checkControlText(englishAt(path)!, text), path).toEqual([]);
      }
    }
  });

  it('are under the translator\'s own, and above those of other places', () => {
    const [chart, sameEnglish] = ['cpanel.tabs.chart.title', 'cpanel.tabs.chart.text_dialog.chart'];
    const earlier = { [chart]: 'gráfico' };
    expect(translationFor(chart, {}, earlier)).toEqual({ text: 'gráfico', from: 'earlier' });
    expect(translationFor(sameEnglish, {}, earlier)).toEqual({ text: 'gráfico', from: 'shared' });
    expect(translationFor(chart, { [chart]: 'diagrama' }, earlier)).toEqual({ text: 'diagrama', from: 'here' });
    // Another place's change doesn't replace it, in the chart or in the file
    const drafts = { [sameEnglish]: 'diagrama' };
    expect(controlTextInUse(chart, drafts, earlier)).toBe('gráfico');
    expect(withSharedTexts(drafts, earlier)[chart]).toBeUndefined();
    expect(withSharedTexts(drafts)[chart]).toBe('diagrama');
  });
});

describe('dataset terms', () => {
  const manifest = JSON.parse(readFileSync(DATA, 'utf8'));
  const terms = termsOf(manifest, (word) => englishPlural(model, word));
  const texts: Record<string, string> = {
    'quantity-0': 'Medianalter', 'locale-0': 'Vietnam (VN)', 'series-0': 'Medianalter in Jahren',
    'units-year': 'Jahren', title: 'Medianalter der Bevölkerung', 'axis-x': 'Jahr', 'axis-y': 'Alter',
  };

  it('are all the words in the chart\'s data', () => {
    expect(terms.map(({ english }) => english)).toEqual([
      'median age', 'Vietnam', 'Median age in years', 'years',
      'Median age of the population in Vietnam 2015', 'Year', 'Age in years',
    ]);
    expect(terms.map(({ id }) => id).sort()).toEqual(Object.keys(texts).sort());
  });

  it('take the place of the English in every description, with no English plurals', async () => {
    usePlurals(model, 'de', (word) => termPlural(word, texts));
    const german = await descriptionsOf(modelFromInlineManifest(withTerms(manifest, texts)));
    const made = [];
    for (const { make } of german) made.push(await make('de'));
    const [full, orientation, , , series] = made;
    expect(made.join(' ')).not.toMatch(/median age|\byears\b|Medianalters|Jahrens/i);
    expect(full).toContain('in Vietnam (VN)');
    // The values' units are the browser's
    expect(full).toContain('24,5 Jahre ');
    expect(orientation).toContain('Medianalter in Jahren.');
    expect(series).toMatch(/^Medianalter in Jahren:/);
  });

  it('leave the chart\'s own data alone, and its English where nothing\'s typed', () => {
    const before = JSON.stringify(manifest);
    expect(withTerms(manifest, {})).toEqual(manifest);
    withTerms(manifest, texts);
    expect(JSON.stringify(manifest)).toBe(before);
  });

  it('can\'t have HTML or code, and can be empty', () => {
    expect(checkTerm('Vietnam', '')).toEqual([]);
    expect(checkTerm('Vietnam', 'Vietnam')).toEqual([]);
    for (const unsafe of ['<img src=x onerror=alert(1)>', '@[highlightTitle]a</span>', '${a:string}']) {
      expect(checkTerm('Vietnam', unsafe), unsafe).not.toEqual([]);
    }
  });
});

describe('controls and messages', () => {
  const all = (nodes: readonly PanelNode[]): PanelNode[] =>
    nodes.flatMap((node) => [node, ...all(node.children)]);
  const nodes = all(PANEL_OUTLINE);
  /** The English of what's directly under the first place with this path */
  const under = (path: string) => nodes.find((node) => node.path === path)!
    .children.map((node) => node.path && englishAt(node.path));

  it('are all in the language file, and each place has its own key', () => {
    for (const { path, title } of nodes) expect(path ? englishAt(path) : title, path).toBeTruthy();
    expect(new Set(nodes.map(({ key }) => key)).size).toBe(nodes.length);
  });

  it('are nested as they are on screen, with a setting\'s choices after it', () => {
    expect(under('cpanel.tabs.chart.popups')).toContain('Popup Options');
    const options = under('cpanel.tabs.chart.popup_dialog.title');
    const shape = options.indexOf('shape');
    expect(options.slice(shape, shape + 4)).toEqual(['shape', 'box', 'box with arrow', 'text only']);
    expect(options).toContain('hover');
  });

  it('has every text, except those that no tab or dialog shows', () => {
    // Settings with no control in the panel, tooltips of choices that are
    // only in the Minimal style's settings, and names no longer used
    const NOT_SHOWN = [
      /^cpanel\.choices\.(the_text_alone_|a_box|the_chart_s_|a_light_tint_|the_series_color|a_short_|the_full_)/,
      /^cpanel\.tabs\.chart\.(pastry_\w+|minimal_mode|show_legend|(popup|font|tactile|sparkbraille)_settings)$/,
      /^cpanel\.tabs\.colors\.(dark_mode|background_color_(light|dark))$/,
      /^cpanel\.tabs\.audio\.(sonification_controls|pause_tour_guide|voices)$/,
      /^cpanel\.tabs\.controls\.(animation_settings|live_update_delay|focus_\w+|nav_run_timeout)$/,
    ];
    const listed = new Set(nodes.map(({ path }) => path));
    const missing = ['cpanel', 'messages', 'keys', 'labels'].flatMap(stringsUnder)
      .filter((path) => !placesWithSameText(path).some((place) => listed.has(place)))
      .filter((path) => !NOT_SHOWN.some((pattern) => pattern.test(path)));
    expect(missing).toEqual([]);
  });

  it('use the translation of another place with the same English, unless they have their own', () => {
    const [first, second] = ['cpanel.tabs.chart.crosshair', 'cpanel.tabs.controls.dyslexia_dialog.title'];
    const places = placesWithSameText('cpanel.tabs.chart.text_dialog.chart');
    expect(places).toContain('cpanel.tabs.chart.title');
    const drafts = { 'cpanel.tabs.chart.title': 'Diagramm' };
    expect(controlTextInUse('cpanel.tabs.chart.text_dialog.chart', drafts)).toBe('Diagramm');
    expect(controlTextInUse('cpanel.tabs.chart.text_dialog.chart',
      { ...drafts, 'cpanel.tabs.chart.text_dialog.chart': 'Grafik' })).toBe('Grafik');
    expect(controlTextInUse(first, drafts)).toBeUndefined();
    expect(controlTextInUse(second, drafts)).toBeUndefined();
    // One that can't be used isn't shared either
    expect(controlTextInUse('cpanel.tabs.chart.text_dialog.chart',
      { 'cpanel.tabs.chart.title': '<b>' })).toBeUndefined();
    // The file has every place
    expect(Object.keys(withSharedTexts(drafts)).sort()).toEqual([...places].sort());
  });

  it('must have the English\'s placeholders, and no HTML', () => {
    expect(checkControlText('Chart style: {style}', 'Diagrammstil: {style}')).toEqual([]);
    expect(checkControlText('Chart style: {style}', 'Diagrammstil: {stil}')).toHaveLength(2);
    expect(checkControlText('help', 'Hilfe & mehr')).toEqual([]);
    expect(checkControlText('help', '<img src=x onerror=alert(1)>')).toHaveLength(1);
    expect(checkControlText('help', '')).toEqual([]);
  });

  it('are used only if there\'s nothing wrong with them', () => {
    const path = 'messages.no_further';
    expect(controlTextInUse(path, { [path]: 'Hier ist Schluss' })).toBe('Hier ist Schluss');
    expect(controlTextInUse(path, { [path]: '<b>Hier</b>' })).toBeUndefined();
    expect(controlTextInUse(path, { [path]: ' ' })).toBeUndefined();
    expect(controlTextInUse(path, {})).toBeUndefined();
  });

  it('are shown again by everything in the panel, shadow roots included', () => {
    const updated: string[] = [];
    const element = (name: string) => Object.assign(
      document.createElement('div'), { requestUpdate: () => { updated.push(name); } });
    const panel = element('panel');
    panel.attachShadow({ mode: 'open' }).append(element('tabs'));
    panel.shadowRoot!.firstElementChild!.append(element('tab'));
    refreshControls(panel);
    expect(updated).toEqual(['panel', 'tabs', 'tab']);
  });
});

describe('loading a downloaded file', () => {
  it('reads only files from this page, and only text in them', () => {
    for (const other of ['', 'null', '[]', '{"language":"de"}', '{"phrases":{}}']) {
      expect(readTranslationFile(other)).toBeUndefined();
    }
    const phrases = { A: { translation: 'eins', isRight: true }, B: { translation: 2 }, C: null, D: { translation: ' ' } };
    expect(readTranslationFile(JSON.stringify({ language: 'de', phrases })))
      .toEqual({ language: 'de', phrases: { A: { translation: 'eins', isRight: true } } });
  });

  it('gives back what was saved, with shared translations still shared', () => {
    const places = pathsWithRepeats();
    const changed = { [places[0]]: 'eins', RISES: 'steigt' };
    const all = withSharedTexts(changed);
    expect(Object.keys(all)).toHaveLength(places.length + 1);
    const file = translationFile('de', { changed: all, right: { RISES: 'steigt' } },
      { english: () => 'x', original: () => undefined, check: () => [] });
    const loaded = withFile(readTranslationFile(JSON.stringify(file))!, { changed: {}, right: {} }, {});
    expect(loaded).toMatchObject({ work: { right: { RISES: 'steigt' } }, replaced: {} });
    expect(withSharedTexts(loaded.work.changed)).toEqual(all);
    expect(Object.keys(loaded.work.changed)).toHaveLength(2);
  });

  it('adds to what\'s saved, counts what it replaces, and keeps what can\'t be used yet', () => {
    const file = { language: 'de', phrases: { A: { translation: 'neu' }, B: { translation: 'gleich' }, [PATH]: { translation: '<b>' } } };
    expect(withFile(file, { changed: { A: 'alt', B: 'gleich', C: 'mein' }, right: { C: 'mein' } }, {})).toEqual({
      work: { changed: { A: 'neu', B: 'gleich', C: 'mein', [PATH]: '<b>' }, right: { C: 'mein' } }, replaced: { A: 'alt' },
    });
  });

  const PATH = 'cpanel.tabs.colors.title';
  /** The places of a text that's in more than one */
  const pathsWithRepeats = () =>
    stringsUnder('cpanel').map(placesWithSameText).find((places) => places.length > 2)!;
});

describe('the downloaded file', () => {
  const english = new Map([['A', 'rises'], ['B', 'in ${x:string}'], ['C', 'falls'], ['D', 'the']]);
  const original = new Map([['A', 'steigt'], ['B', 'in ${x:string}'], ['C', 'sinkt'], ['D', 'the']]);
  const fileWith = (changed: Record<string, string>, right: Record<string, string>) =>
    translationFile('de', { changed, right }, {
      english: (id) => english.get(id), original: (id) => original.get(id),
      check: (_id, english, text) => checkPhrase(english, text),
    });

  it('has what was changed, and what\'s right as it is', () => {
    expect(fileWith({ A: 'klettert' }, { B: 'in ${x:string}' })).toEqual({
      language: 'de',
      phrases: {
        A: { english: 'rises', translation: 'klettert' },
        B: { english: 'in ${x:string}', translation: 'in ${x:string}', isRight: true },
      },
    });
  });

  it('leaves out what was changed back, and "right" for a text that has changed since', () => {
    expect(fileWith({ C: 'sinkt', D: 'das' }, { D: 'the' }).phrases)
      .toEqual({ D: { english: 'the', translation: 'das' } });
  });

  it('keeps work that can\'t be used yet, and says why', () => {
    const { B, OLD } = fileWith({ B: 'in', OLD: 'alt' }, {}).phrases;
    expect(B).toMatchObject({ translation: 'in', problems: ['${x:string} is missing.'] });
    expect(OLD.translation).toBe('alt');
    expect(OLD.problems).toHaveLength(1);
  });
});

describe('saving drafts', () => {
  beforeEach(() => localStorage.clear());

  const work = { changed: { 'TREND.RISES': 'klettert' }, right: { 'PLANE.X': 'in' } };
  const none = { changed: {}, right: {} };

  it('keeps them by language, and through the showcase\'s Reset chart settings', () => {
    expect(saveWork('de', work)).toBe(true);
    clearSavedSettings(localStorage);
    expect(loadWork('de')).toEqual(work);
    expect(loadWork('es')).toEqual(none);
  });

  it('ignores what isn\'t a draft', () => {
    for (const other of ['not JSON', 'null', '[]', '{"changed": "a"}', '{"changed": null, "right": 3}']) {
      localStorage.setItem(keyFor('de'), other);
      expect(loadWork('de'), other).toEqual(none);
    }
    localStorage.setItem(keyFor('de'), '{"changed": {"A": 1, "B": "b", "C": ""}}');
    expect(loadWork('de')).toEqual({ changed: { B: 'b' }, right: {} });
  });

  it('merges what two tabs changed, and what they removed', () => {
    const before = { changed: { A: 'a', B: 'b', C: 'c' }, right: { X: 'x', Y: 'y' } };
    // This tab changed A, removed B, and marked Z. The other changed C, added D, and unmarked X.
    const mine = { changed: { A: 'a2', B: '', C: 'c' }, right: { X: 'x', Y: 'y', Z: 'z' } };
    const now = { changed: { A: 'a', B: 'b', C: 'c2', D: 'd' }, right: { Y: 'y' } };
    const { work, others, conflicts } = mergeWork(before, mine, now);
    expect(work).toEqual({ changed: { A: 'a2', C: 'c2', D: 'd' }, right: { Y: 'y', Z: 'z' } });
    expect(others).toEqual([
      { part: 'changed', id: 'C', text: 'c2' }, { part: 'changed', id: 'D', text: 'd' },
      { part: 'right', id: 'X', text: undefined },
    ]);
    expect(conflicts).toEqual([]);
  });

  it('uses this tab\'s when both changed the same one, and says what the other was', () => {
    const [before, mine, now] = ['a', 'mine', 'theirs'].map((A) => ({ changed: { A }, right: {} }));
    expect(mergeWork(before, mine, now)).toEqual({
      work: mine, others: [], conflicts: [{ part: 'changed', id: 'A', text: 'theirs' }],
    });
    expect(mergeWork(before, mine, mine).conflicts).toEqual([]);
  });
});
