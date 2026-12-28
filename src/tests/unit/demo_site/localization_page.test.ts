// THE LOCALIZATION PAGE ITSELF: that it starts in each kind of language, with
// what can be translated in it. The page is the real one, but the chart is a
// stand-in, since a real one can't be drawn without a browser.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { modelFromInlineManifest } from '@fizz/chartsignal-internal';

vi.mock('../../../../lib/index', () => ({}));

const PAGE = readFileSync('demo-site/tools/localization/index.html', 'utf8');
const dataOf = (name: string) => readFileSync(`demo-site/public/tools/localization/${name}`, 'utf8');
const find = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

// WHAT AN OPEN PAGE LEAVES RUNNING. A browser stops it all when it leaves a
// page. Here, a page that's been replaced could still change ChartSignal's
// phrases, which every page in this file shares, so each is closed first.
const PAUSE_MS = 400; // as in main.ts
const timers = new Set<ReturnType<typeof setTimeout>>();
const listeners: [string, EventListener][] = [];
let updates = { started: 0, finished: 0 };
let isOpen = false;

function trackPage(): void {
  isOpen = true;
  const [setTimer, addListener] = [globalThis.setTimeout, window.addEventListener.bind(window)];
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, delay?: number) => {
    if (delay !== PAUSE_MS) return setTimer(run, delay);
    // An update that was asked for by a page that's closed
    if (!isOpen) return undefined;
    const timer = setTimer(() => {
      timers.delete(timer);
      updates.started++;
      run();
    }, delay);
    timers.add(timer);
    return timer;
  }) as never);
  vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, listener: EventListener) => {
    listeners.push([type, listener]);
    addListener(type, listener);
  }) as never);
}

async function closePages(): Promise<void> {
  if (!isOpen) return;
  isOpen = false;
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  for (const [type, listener] of listeners.splice(0)) window.removeEventListener(type, listener);
  // One that had started
  await vi.waitFor(() => expect(updates.finished).toBeGreaterThanOrEqual(updates.started), 5000);
  updates = { started: 0, finished: 0 };
  vi.mocked(globalThis.setTimeout).mockRestore();
  vi.mocked(window.addEventListener).mockRestore();
}

/** Load the page for a language, and wait until it can be used. `isSecondTab` leaves the one before it open. */
async function load(
  language: string, chart = '&type=line&data=median-age', { isSecondTab = false } = {},
): Promise<void> {
  if (!isSecondTab) {
    await closePages();
    trackPage();
  }
  // The page's modules keep the language they start with
  vi.resetModules();
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM
    .setURL(`http://localhost/tools/localization/?language=${language}${chart}`);
  document.body.innerHTML = PAGE.slice(PAGE.indexOf('<body>') + 6, PAGE.indexOf('</body>'));
  vi.stubGlobal('fetch', async (url: string) => new Response(dataOf(url)));
  const { CHART, DATA_URL } = await import('../../../../demo-site/src/localization/charts');
  const manifest = JSON.parse(dataOf(DATA_URL));
  manifest.jim.datasets[0].representation.subtype = CHART.type;
  Object.assign(find('para-chart'), {
    ready: Promise.resolve(),
    waitForManifest: async () => {},
    paraState: { model: modelFromInlineManifest(manifest) },
    api: { chartInfo: { refreshDescriptions: async () => { updates.finished++; } } },
    controlPanel: Object.assign(document.createElement('div'), { showTab: async () => {} }),
  });
  await import('../../../../demo-site/src/localization/main');
  await vi.waitFor(() => expect(find<HTMLButtonElement>('#download').disabled).toBe(false), 10_000);
  // The first descriptions weren't from a timer
  updates.finished = updates.started;
}

/** Choose a file for "Load a file", and wait for what the page says, or for it to start again */
async function choose(contents: string, reload: { mock: { calls: unknown[] } }): Promise<string> {
  const input = find<HTMLInputElement>('#file');
  find('#tool-status').textContent = '';
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([contents], 'es.json')] });
  const before = reload.mock.calls.length;
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() =>
    expect(find('#tool-status').textContent !== '' || reload.mock.calls.length > before).toBe(true));
  return find('#tool-status').textContent!;
}

const keyOf = (language: string) => `localization-tool:work:${language}`;
const workIn = (language: string) => JSON.parse(localStorage.getItem(keyOf(language))!);
const type = (field: HTMLTextAreaElement, text: string) => {
  field.value = text;
  field.dispatchEvent(new Event('input'));
};
const numberIn = (element: Element) => Number(element.textContent!.match(/\d+/)![0]);

const isShown = (selector: string) => !find(selector).closest('[hidden]');
/** The text boxes in the Control Panel's tab with this name, once it's open */
async function fieldsIn(tab: string): Promise<HTMLTextAreaElement[]> {
  const details = [...document.querySelectorAll<HTMLDetailsElement>('#controls details')]
    .find((each) => each.querySelector('summary span')!.textContent === tab)!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
  await vi.waitFor(() => expect(details.querySelector('textarea')).not.toBeNull());
  return [...details.querySelectorAll('textarea')];
}

// Each test opens up to three whole pages, which is slow on a busy computer
describe('the localization page', { timeout: 20_000 }, () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(async () => {
    await closePages();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('has its own styles after the site\'s, in the built page too', () => {
    // The build can change the order of a page's links, so there's only one
    expect(PAGE.match(/rel="stylesheet"[^>]*/g)).toEqual(['rel="stylesheet" href="../../src/localization/localization.css"']);
    const css = readFileSync('demo-site/src/localization/localization.css', 'utf8').replace(/\/\*[^]*?\*\//g, '');
    expect(css.trim()).toMatch(/^@import '..\/site.css';/);
  });

  it('has descriptions, with goals, and the finished text to check, in Spanish', async () => {
    await load('es-MX');
    expect(find('#tool-status').textContent).toBe('');
    expect(find<HTMLSelectElement>('#language').value).toBe('es');
    expect(find<HTMLSelectElement>('#subtag').value).toBe('MX');
    expect(find('para-chart').getAttribute('config')).toContain('"es-MX"');
    expect(isShown('#phrases') && isShown('#terms')).toBe(true);
    expect(isShown('#no-descriptions')).toBe(false);
    expect(find('#texts').textContent).toContain('El gráfico tiene 21 registros');
    expect(find('#texts').textContent).toContain('la evolución de la edad mediana');
    expect(document.querySelectorAll('#phrases textarea').length).toBeGreaterThan(10);

    const [colors] = await fieldsIn('colors');
    expect(colors.value).toBe('colores');
    expect(colors.closest('li')!.querySelector('.status')!.textContent).toContain('please check it');
  });

  it('has only the controls and messages in a language ChartSignal doesn\'t have', async () => {
    await load('fr-CA');
    expect(isShown('#phrases') || isShown('#terms') || isShown('#texts')).toBe(false);
    expect(isShown('#no-descriptions') && isShown('#controls')).toBe(true);
    expect(find<HTMLDetailsElement>('#controls-part').open).toBe(true);

    const [colors] = await fieldsIn('colors');
    expect(colors.value).toBe('');
    colors.value = 'couleurs';
    colors.dispatchEvent(new Event('input'));
    expect(localStorage.getItem(keyOf('fr-CA'))).toContain('couleurs');
  });

  it('has a second menu, with the kinds of the language in the first', async () => {
    await load('de');
    const [language, subtag] = [find<HTMLSelectElement>('#language'), find<HTMLSelectElement>('#subtag')];
    const kinds = () => [...subtag.options].map(({ text }) => text);
    expect(subtag.disabled).toBe(true);
    expect(kinds()).toEqual(['All']);
    language.value = 'fr';
    language.dispatchEvent(new Event('change'));
    expect(subtag.disabled).toBe(false);
    expect(kinds()).toEqual(['France', 'Canada']);
    subtag.value = 'CA';
    find('#language-form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(location.search).toBe('?language=fr-CA&type=line&data=median-age');
  });

  it('starts a kind of English from the English, and keeps the original beside it', async () => {
    await load('en-GB');
    expect(find<HTMLSelectElement>('#subtag').value).toBe('GB');
    // Being the same as the English isn't a problem here
    expect(document.querySelectorAll('.same-as-english, .missing')).toHaveLength(0);
    const [colors] = await fieldsIn('colors');
    expect(colors.value).toBe('colors');
    expect(document.querySelectorAll('.same-as-english, .missing')).toHaveLength(0);

    const texts = () => [...find('#texts').querySelectorAll('dd')].map((each) => each.textContent!);
    const [original, now] = texts();
    expect(now).toBe(original);
    const plural = find<HTMLTextAreaElement>('[id="phrase-RECORD#other"]');
    plural.value = 'entries';
    plural.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(texts().join(' ')).toContain('21 entries'), 3000);
    expect(texts().join(' ')).toContain('21 records');
  });

  it('starts a country\'s Spanish from Latin America\'s, and keeps only what\'s different', async () => {
    const save = (language: string, changed: object) =>
      localStorage.setItem(keyOf(language), JSON.stringify({ changed }));
    const [COLORS, DATA_TAB] = ['cpanel.tabs.colors.title', 'cpanel.tabs.data.title'];
    save('es-419', { 'RECORD#other': 'datos', [COLORS]: 'los colores', [DATA_TAB]: '<b>datos</b>' });
    save('es-GT', { 'RECORD': 'dato' });
    await load('es-GT');
    expect(isShown('#shared-language')).toBe(true);
    expect(find('#shared-language').textContent).toContain('Spanish (Latin America)');
    expect(find('#texts').textContent).toContain('21 datos');

    const [colors] = await fieldsIn('colors');
    expect(colors.value).toBe('los colores');
    expect(colors.closest('li')!.querySelector('.status')!.textContent).toContain('From Spanish (Latin America)');
    // One that can't be used isn't shared
    expect((await fieldsIn('data'))[0].value).toBe('datos');

    colors.value = 'colorcitos';
    colors.dispatchEvent(new Event('input'));
    expect(workIn('es-GT').changed).toEqual({ RECORD: 'dato', [COLORS]: 'colorcitos' });
    expect(localStorage.getItem(keyOf('es-419'))).toContain('los colores');

    // Spain doesn't start from it
    await load('es-ES');
    expect(isShown('#shared-language')).toBe(false);
    expect((await fieldsIn('colors'))[0].value).toBe('colores');
  });

  it('loads a translator\'s file into the language it\'s for, and asks before replacing changes', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
    const COLORS = 'cpanel.tabs.colors.title';
    const file = (language: string, colors: string) => JSON.stringify({ language, phrases: {
      [COLORS]: { english: 'colors', translation: colors },
      'RECORD#other': { english: 'records', translation: 'datos' },
      'cpanel.tabs.data.title': { translation: '<img src=x onerror=alert(1)>' },
    } });
    await load('es-CL');
    expect(await choose('{"a": 1}', reload)).toBe('That isn\'t a file from this page.');
    expect(await choose(file('de', 'Farben'), reload)).toBe('That file is for German. Change the language first.');
    expect(reload).not.toHaveBeenCalled();

    // Latin America's is what Chile starts from, not Chile's own
    await choose(file('es-419', 'los colores'), reload);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(keyOf('es-CL'))).toBeNull();
    await load('es-CL');
    expect(find('#tool-status').textContent).toBe('Loaded 3 phrases for Spanish (Latin America).');
    expect(find('#texts').textContent).toContain('21 datos');
    expect((await fieldsIn('colors'))[0].value).toBe('los colores');
    expect((await fieldsIn('data'))[0].value).toBe('datos');
    expect(document.querySelector('img')).toBeNull();

    // Saying no keeps everything as it was
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const input = find<HTMLInputElement>('#file');
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([file('es-419', 'otros')], 'es.json')] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(
      'This replaces 1 saved change to Spanish (Latin America). Load the file?'));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(keyOf('es-419'))).toContain('los colores');
  });

  it('has menus of charts, and links to go through them in order', async () => {
    await load('es-MX', '');
    const [type, data] = [find<HTMLSelectElement>('#chart-type'), find<HTMLSelectElement>('#chart-data')];
    const chart = find('para-chart');
    expect([type.value, data.value]).toEqual(['line', 'median-age']);
    expect(chart.getAttribute('manifest')).toBe('data/median-age.json');
    expect(chart.getAttribute('forcecharttype')).toBe('line');
    expect(find('#previous-chart').hasAttribute('href')).toBe(false);
    expect(find('#next-chart').getAttribute('href')).toBe('?language=es-MX&type=line&data=china-gdp');

    // The same data as another type, if there is one
    type.value = 'column';
    type.dispatchEvent(new Event('change'));
    expect(data.value).toBe('median-age');
    type.value = 'pie';
    type.dispatchEvent(new Event('change'));
    expect(data.value).toBe('combo-sales');
    find('#chart-form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(location.search).toBe('?language=es-MX&type=pie&data=combo-sales');
  });

  it('says how many phrases and controls are left, and counts down', async () => {
    await load('de');
    const numbers = (selector: string) => find(selector).textContent!.match(/\d+/g)!.map(Number);
    const [inChart, inAll] = numbers('#phrases-left');
    expect(inChart).toBeGreaterThan(0);
    expect(inAll).toBeGreaterThan(inChart);
    const data = find<HTMLSelectElement>('#chart-data');
    expect(data.selectedOptions[0].text).toBe(`Median age in Vietnam (${inChart} left)`);

    // As many as are marked as the same as the English
    const left = [...document.querySelectorAll('#phrases .phrase')].find((each) =>
      each.querySelector(':scope > dl .same-as-english') && each.querySelector(':scope > .right'))!;
    left.querySelector<HTMLInputElement>(':scope > .right input')!.click();
    expect(numbers('#phrases-left')).toEqual([inChart - 1, inAll - 1]);
    expect(data.value).toBe('median-age');
    expect(data.selectedOptions[0].text).toBe(`Median age in Vietnam (${inChart - 1} left)`);

    const [controls] = numbers('#controls-left');
    const [colors] = await fieldsIn('colors');
    colors.value = 'Farben';
    colors.dispatchEvent(new Event('input'));
    // Every place with the same English is done, too
    expect(numbers('#controls-left')[0]).toBeLessThan(controls);

    await load('en-GB');
    expect(find('#phrases-left').textContent).toBe('');
    expect(find('#controls-left').textContent).toBe('');
  });

  it('counts earlier work as left until someone says it\'s right, and its countries don\'t check it again', async () => {
    const left = () => Number(find('#controls-left').textContent!.match(/\d+/)![0]);
    const colorsItem = async () => (await fieldsIn('colors'))[0].closest('li')!;
    await load('es-419');
    const before = left();
    const item = await colorsItem();
    const checkbox = item.querySelector<HTMLInputElement>(':scope > .right input')!;
    expect(checkbox.checked).toBe(false);
    checkbox.click();
    expect(left()).toBeLessThan(before);
    expect(item.querySelector(':scope > [id^="status-"]')!.textContent).toBe('');
    expect(workIn('es-419').right)
      .toMatchObject({ 'cpanel.tabs.colors.title': 'colores' });
    // Unchecking it undoes that
    checkbox.click();
    expect(left()).toBe(before);
    expect(workIn('es-419').right).toEqual({});
    checkbox.click();

    await load('es-CL');
    const there = await colorsItem();
    expect(there.querySelector('.status')!.textContent).toContain('From Spanish (Latin America)');
    expect(there.querySelector(':scope > .right')).toBeNull();
    // Spain doesn't start from it, so it's checked there too
    await load('es-ES');
    expect((await colorsItem()).querySelector<HTMLInputElement>(':scope > .right input')!.checked).toBe(false);
  });

  it('has ChartSignal\'s Spanish descriptions checked too, once for every country', async () => {
    const left = () => find('#phrases-left').textContent!.match(/\d+/g)!.map(Number);
    const rises = () => find('[id="phrase-TREND.RISES"]').closest('li')!;
    await load('es-419');
    const [inChart, inAll] = left();
    expect(inAll).toBeGreaterThan(100);
    expect(rises().querySelector('dl .status')!.textContent).toContain('please check it');
    rises().querySelector<HTMLInputElement>(':scope > .right input')!.click();
    expect(left()).toEqual([inChart - 1, inAll - 1]);
    expect(rises().querySelector(':scope > dl .status')).toBeNull();

    // Changing one checks it too
    const falls = find<HTMLTextAreaElement>('[id="phrase-TREND.FALLS"]');
    falls.value = 'desciende';
    falls.dispatchEvent(new Event('input'));
    expect(left()).toEqual([inChart - 2, inAll - 2]);

    await load('es-CL');
    expect(left()).toEqual([inChart - 2, inAll - 2]);
    expect(rises().querySelector(':scope > .right')).toBeNull();
    expect(rises().querySelector('dl .status')!.textContent).toContain('From Spanish (Latin America)');
    // A change just before leaving the page doesn't reach the next one
    type(find<HTMLTextAreaElement>('#phrases textarea'), 'x');
    await load('es-ES');
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS + 100));
    expect(left()).toEqual([inChart, inAll]);
  });

  it('shows the translation there was before a change, and can go back to it', async () => {
    await load('es-MX');
    const item = () => find('[id="phrase-TREND.RISES"]').closest('li')!;
    const field = item().querySelector('textarea')!;
    const before = field.value;
    const left = find('#phrases-left').textContent;
    expect(document.querySelector('.before')).toBeNull();
    // One with a problem can go back too
    for (const text of ['crece', 'crece>']) {
      type(field, text);
      expect(item().querySelector(':scope > .before span')!.textContent).toBe(before);
      item().querySelector<HTMLButtonElement>(':scope > .before button')!.click();
      expect(field.value).toBe(before);
      expect(field.getAttribute('aria-invalid')).toBe('false');
      expect(document.activeElement).toBe(field);
      expect(document.querySelector('.before')).toBeNull();
      expect(workIn('es-MX').changed).toEqual({});
      expect(find('#phrases-left').textContent).toBe(left);
    }

    const [colors] = await fieldsIn('colors');
    type(colors, 'los colores');
    const change = colors.closest('li')!.querySelector(':scope > .before')!;
    expect(change.querySelector('span')!.textContent).toBe('colores');
    change.querySelector('button')!.click();
    expect(colors.value).toBe('colores');

    // The English is there already, so it isn't shown again
    await load('fr-CA');
    const [couleurs] = await fieldsIn('colors');
    type(couleurs, 'couleurs');
    expect(document.querySelector('.before')).toBeNull();
  });

  it('keeps what two tabs change at once, and what each removes', async () => {
    const [COLORS, DATA_TAB] = ['cpanel.tabs.colors.title', 'cpanel.tabs.data.title'];
    localStorage.setItem(keyOf('fr-CA'), JSON.stringify({ changed: { [COLORS]: 'vieux', OLD: 'ancien' } }));
    // Both are open, though only the second is in the document
    await load('fr-CA');
    const [dataInA] = await fieldsIn('data');
    await load('fr-CA', '&type=pie&data=universe', { isSecondTab: true });
    const [colorsInB] = await fieldsIn('colors');

    type(dataInA, 'données');
    type(colorsInB, '');
    colorsInB.dispatchEvent(new Event('change'));
    expect(workIn('fr-CA').changed).toEqual({ [DATA_TAB]: 'données', OLD: 'ancien' });
    type(dataInA, 'les données');
    expect(workIn('fr-CA').changed).toEqual({ [DATA_TAB]: 'les données', OLD: 'ancien' });

    // An open tab shows the other's change, and doesn't wait for one of its own
    const [dataInB] = await fieldsIn('data');
    expect(dataInB.value).toBe('données');
    window.dispatchEvent(new StorageEvent('storage', { key: keyOf('fr-CA') }));
    expect(dataInB.value).toBe('les données');

    // Both change the same one, before either hears of the other's
    type(dataInA, 'A');
    type(dataInB, 'B');
    expect(workIn('fr-CA').changed[DATA_TAB]).toBe('B');
    expect(find('#tool-status').textContent).toBe('This was changed in another tab too, to “A”. Yours is saved instead.');
  });

  it('keeps what another tab saves while it asks about a file, and asks again if that matters', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
    const [DATA_TAB, COLORS] = ['cpanel.tabs.data.title', 'cpanel.tabs.colors.title'];
    const saveElsewhere = (changed: object, right: object) =>
      localStorage.setItem(keyOf('fr-CA'), JSON.stringify({ changed, right }));
    const contents = JSON.stringify({ language: 'fr-CA', phrases: { [DATA_TAB]: { translation: 'les données' } } });
    saveElsewhere({ [DATA_TAB]: 'données' }, {});
    await load('fr-CA');

    // Another text: it's kept, and there's nothing more to ask
    const confirm = vi.fn(() => {
      saveElsewhere({ [DATA_TAB]: 'données', [COLORS]: 'couleurs' }, { A: 'a' });
      return true;
    });
    vi.stubGlobal('confirm', confirm);
    await choose(contents, reload);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(workIn('fr-CA')).toEqual({ changed: { [DATA_TAB]: 'les données', [COLORS]: 'couleurs' }, right: { A: 'a' } });

    // The same text: the first answer was about another one
    saveElsewhere({ [DATA_TAB]: 'données' }, {});
    const answers = [true, false];
    const askTwice = vi.fn(() => {
      saveElsewhere({ [DATA_TAB]: 'mes données' }, {});
      return answers.shift()!;
    });
    vi.stubGlobal('confirm', askTwice);
    find('#tool-status').textContent = '';
    const input = find<HTMLInputElement>('#file');
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([contents], 'fr.json')] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(askTwice).toHaveBeenCalledTimes(2));
    expect(workIn('fr-CA').changed).toEqual({ [DATA_TAB]: 'mes données' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('offers Restore where a shared text was changed, and gives back what it shows', async () => {
    await load('es-MX');
    // Two places with the same English, and one earlier translation
    const places = async () => (await fieldsIn('data')).filter((field) =>
      field.closest('li')!.querySelector('label')!.textContent!.toLowerCase() === 'source links');
    const [first, second] = await places();
    const beforeIn = (field: Element) => field.closest('li')!.querySelector(':scope > .before');
    const original = first.value;
    type(first, 'Fuentes');
    expect(second.value).toBe('Fuentes');
    expect(beforeIn(first)!.querySelector('span')!.textContent).toBe(original);
    expect(beforeIn(second)).toBeNull();

    // The second changed too: without its own, it shares the first's
    type(second, 'Orígenes');
    expect(beforeIn(second)!.querySelector('span')!.textContent).toBe('Fuentes');
    beforeIn(second)!.querySelector('button')!.click();
    expect([first.value, second.value]).toEqual(['Fuentes', 'Fuentes']);
    await load('es-MX');
    const [firstAgain, secondAgain] = await places();
    expect([firstAgain.value, secondAgain.value]).toEqual(['Fuentes', 'Fuentes']);
    beforeIn(firstAgain)!.querySelector('button')!.click();
    expect([firstAgain.value, secondAgain.value]).toEqual([original, original]);
    expect(workIn('es-MX').changed).toEqual({});
  });

  it('loads all of a file, or none of it', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
    const DATA_TAB = 'cpanel.tabs.data.title';
    const before = { changed: { [DATA_TAB]: 'données' }, right: { A: 'a' } };
    localStorage.setItem(keyOf('fr-CA'), JSON.stringify(before));
    await load('fr-CA');
    vi.stubGlobal('confirm', () => true);
    const contents = JSON.stringify({ language: 'fr-CA', phrases: {
      [DATA_TAB]: { translation: 'importé', isRight: true }, B: { translation: 'b' },
    } });
    // The browser's storage is full
    const storage = localStorage;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.getItem(key), setItem: () => { throw new Error('full'); },
    });
    expect(await choose(contents, reload)).toContain('can\'t be loaded');
    vi.stubGlobal('localStorage', storage);
    expect(reload).not.toHaveBeenCalled();
    expect(workIn('fr-CA')).toEqual(before);
    expect((await fieldsIn('data'))[0].value).toBe('données');

    await choose(contents, reload);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(workIn('fr-CA')).toEqual({ changed: { [DATA_TAB]: 'importé', B: 'b' }, right: { A: 'a', [DATA_TAB]: 'importé' } });
  });

  it('counts a text with a problem as left, whatever was there before', async () => {
    await load('fr-CA');
    const [colors] = await fieldsIn('colors');
    const missing = numberIn(find('#controls-left'));
    type(colors, 'couleurs>');
    expect(colors.getAttribute('aria-invalid')).toBe('true');
    expect(numberIn(find('#controls-left'))).toBe(missing);
    type(colors, 'couleurs');
    expect(numberIn(find('#controls-left'))).toBeLessThan(missing);

    await load('de');
    const plural = () => find<HTMLTextAreaElement>('[id="phrase-RECORD#other"]');
    type(find<HTMLTextAreaElement>('[id="phrase-RECORD"]'), 'Eintrag');
    type(plural(), 'Einträge');
    const done = find('#phrases-left').textContent!;
    const inMenu = () => numberIn(find<HTMLSelectElement>('#chart-data').selectedOptions[0]);
    const doneInMenu = inMenu();
    // Only one of its two forms
    type(plural(), 'Einträge>');
    const left = find('#phrases-left').textContent!;
    expect(left.match(/\d+/g)!.map(Number)).toEqual(done.match(/\d+/g)!.map((count) => Number(count) + 1));
    expect(inMenu()).toBe(doneInMenu + 1);
    type(plural(), 'Einträge');
    expect(find('#phrases-left').textContent).toBe(done);
    // The same after a reload. ChartSignal's phrases stay changed between
    // loads in a test, though not in a browser, so its text is put back first.
    type(find<HTMLTextAreaElement>('[id="phrase-RECORD"]'), 'record');
    type(plural(), 'records');
    localStorage.setItem(keyOf('de'), JSON.stringify({ changed: { 'RECORD': 'Eintrag', 'RECORD#other': 'Einträge>' } }));
    await load('de');
    expect(plural().getAttribute('aria-invalid')).toBe('true');
    expect(find('#phrases-left').textContent).toBe(left);
    type(plural(), 'Einträge');
    expect(find('#phrases-left').textContent).toBe(done);
  });

  it('shows another chart\'s own descriptions, goal, and dataset terms', async () => {
    await load('de', '&type=donut&data=universe');
    expect(find('#texts').textContent).toContain('This donut chart shows');
    expect(find('#texts').textContent).toContain('Dieses Ringdiagramm zeigt');
    expect(find('#terms').textContent).toContain('Dark Energy');
    const slice = [...document.querySelectorAll<HTMLElement>('#terms li')]
      .find((term) => term.querySelector('label')!.textContent === 'Dark Energy')!.querySelector('textarea')!;
    slice.value = 'Dunkle Energie';
    slice.dispatchEvent(new Event('input'));
    const now = () => [...find('#texts').querySelectorAll('dd')].at(2)!.textContent;
    await vi.waitFor(() => expect(now()).toContain('Dunkle Energie'), 3000);
  });

  it('starts from ParaCharts\' own Japanese', async () => {
    await load('ja');
    const [colors] = await fieldsIn('colors');
    expect(colors.value).toMatch(/\p{Script=Han}|\p{Script=Katakana}/u);
  });
});
