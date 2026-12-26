// THE LOCALIZATION TOOL, A PROTOTYPE: a chart in the language being translated,
// with the phrases its descriptions are made of, its Control
// Panel, and its messages. Changing a text changes the chart. ChartSignal
// can't describe charts in most languages yet; those have only the controls
// and messages.
// Plan: _ignore/ai/claude/localization-tool-plan.md
import { // first: see there
  DESCRIBED_IN, drafts, earlier, IS_ENGLISH, LANGUAGE, LANGUAGE_NAME, LANGUAGES, nameOf, right, shared,
  SHARED_LANGUAGE, sharedRight, tagFor, TAGS,
} from './language';
import {
  addressOf, CHART, CHARTS, DATA_URL, DATASETS, phrasesOf, TYPE_NAMES, type ChartChoice, type MenuType,
} from './charts'; // before ParaCharts too
import '../../../lib/index';
import { modelFromInlineManifest, type LangTag, type Manifest } from '@fizz/chartsignal-internal';
import { html, nothing, render, type TemplateResult } from 'lit';
import {
  descriptionsOf, englishPlural, phraseTable, pluralsMade, traceUseful, usePlurals, type Description,
} from './descriptions';
import {
  checkControlText, englishAt, placesWithSameText, refreshControls, translationFor, withSharedTexts,
} from './controls';
import { download, translationFile } from './download';
import { copyOf, keyFor, loadWork, mergeWork, saveWork, type OtherChange } from './drafts';
import { earlierTexts } from './earlier';
import { goalsFor } from './goals';
import { readTranslationFile, withFile } from './load';
import { PANEL_OUTLINE, type PanelNode } from './panel_outline';
import {
  addToOutline, childrenIn, COUNTED, examplesOf, hasWords, isStillEnglish, LivePhrases,
  phrasesIn, pluralIdOf, problemsToFix,
  type Outline, type TracedText,
} from './phrases';
import { checkTerm, termPlural, termsOf, withTerms, type Term } from './terms';

/** How long after the last keystroke the descriptions change */
const PAUSE_MS = 400;
/** Where the message about a loaded file is kept while the page starts again */
const LOADED_KEY = 'localization-tool:loaded';

const chart = document.querySelector('para-chart')!;
const textsElement = document.querySelector<HTMLElement>('#texts')!;
const phrasesElement = document.querySelector<HTMLElement>('#phrases')!;
const termsElement = document.querySelector<HTMLElement>('#terms')!;
const controlsPart = document.querySelector<HTMLDetailsElement>('#controls-part')!;
const controlsElement = document.querySelector<HTMLElement>('#controls')!;
const status = document.querySelector<HTMLElement>('#tool-status')!;
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const loadButton = document.querySelector<HTMLButtonElement>('#load')!;
const fileInput = document.querySelector<HTMLInputElement>('#file')!;
const languageMenu = document.querySelector<HTMLSelectElement>('#language')!;
const subtagMenu = document.querySelector<HTMLSelectElement>('#subtag')!;
const phrasesLeftElement = document.querySelector<HTMLElement>('#phrases-left')!;
const controlsLeftElement = document.querySelector<HTMLElement>('#controls-left')!;
const typeMenu = document.querySelector<HTMLSelectElement>('#chart-type')!;
const dataMenu = document.querySelector<HTMLSelectElement>('#chart-data')!;
const restoreButton = document.querySelector<HTMLButtonElement>('#restore')!;

let descriptions: Description[] = [];
let english = new Map<string, string>();
/** Only if ChartSignal has the language: nothing that shows phrases is on the page without it */
let phrases: LivePhrases;
let englishTexts = new Map<string, TracedText>();
const texts = new Map<string, TracedText>();
/** The phrases to list. One that's no longer used stays, so none disappears while it's being changed. */
const outline: Outline = new Map();
/** What's in the text boxes that isn't in use, because of a problem */
const rejected = new Map<string, string>();
/** The work as this tab last read or saved it, to tell what was changed here from what another tab changed */
let savedWork = copyOf({ changed: drafts, right });
let focused: string | undefined;
/** The chart's data as it came, the words in it, and what's typed for them. Only here: they aren't saved. */
let manifest: Manifest;
let terms: Term[] = [];
const termTexts: Record<string, string> = {};

async function start(): Promise<void> {
  // Before the chart is ready, since opening their section opens a tab
  renderControls();
  renderLanguage();
  renderCharts();
  await chart.ready;
  if (DESCRIBED_IN) await startDescriptions(DESCRIBED_IN);
  downloadButton.disabled = false;
  loadButton.disabled = false;
  restoreButton.disabled = false;
  // Set when a file is loaded
  try {
    status.textContent = sessionStorage.getItem(LOADED_KEY);
    sessionStorage.removeItem(LOADED_KEY);
  } catch { /* Storage is blocked, so no file was loaded */ }
}

/** The kinds of the language that's chosen in the menu. One with none has nothing to choose. */
function renderSubtags(chosen?: string): void {
  const subtags = Object.entries(LANGUAGES[languageMenu.value].subtags ?? { '': 'All' });
  render(subtags.map(([code, name]) => html`<option value=${code}>${name}</option>`), subtagMenu);
  subtagMenu.value = chosen ?? subtags[0][0];
  subtagMenu.disabled = subtags.length === 1;
}

languageMenu.addEventListener('change', () => renderSubtags());
document.querySelector('#language-form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  location.search = addressOf(tagFor(languageMenu.value, subtagMenu.value), CHART);
});

/** The datasets there are for the chosen type. The one that's chosen stays, if the type has it. */
function renderDatasets(chosen: string): void {
  const datasets = CHARTS.filter(({ type }) => type === typeMenu.value).map(({ data }) => data);
  render(datasets.map((data) => html`<option value=${data}>${DATASETS[data].name}${
    leftInCharts([{ type: typeMenu.value as MenuType, data }])}</option>`), dataMenu);
  dataMenu.value = datasets.includes(chosen) ? chosen : datasets[0];
  dataMenu.disabled = datasets.length === 1;
}

typeMenu.addEventListener('change', () => renderDatasets(dataMenu.value));
document.querySelector('#chart-form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  location.search = addressOf(LANGUAGE, { type: typeMenu.value as MenuType, data: dataMenu.value });
});

function renderTypes(): void {
  render(Object.entries(TYPE_NAMES).map(([type, name]) => html`<option value=${type}>${name}${
    leftInCharts(CHARTS.filter((chart) => chart.type === type))}</option>`), typeMenu);
}

/** The menus of charts, and the links to the ones before and after */
function renderCharts(): void {
  renderTypes();
  typeMenu.value = CHART.type;
  renderDatasets(CHART.data);

  const index = CHARTS.findIndex(({ type, data }) => type === CHART.type && data === CHART.data);
  document.querySelector('#chart-number')!.textContent = `Chart ${index + 1} of ${CHARTS.length}`;
  for (const [id, other] of [['previous-chart', CHARTS[index - 1]], ['next-chart', CHARTS[index + 1]]] as const) {
    const link = document.querySelector<HTMLAnchorElement>(`#${id}`)!;
    // At either end, it's text that isn't a link
    if (other) link.href = addressOf(LANGUAGE, other);
  }
}

/** The menus of languages, and what can be translated */
function renderLanguage(): void {
  const [language, subtag] = LANGUAGE.split('-');
  render(Object.entries(LANGUAGES).map(([code, { name }]) => html`<option value=${code}>${name}</option>`),
    languageMenu);
  languageMenu.value = language;
  renderSubtags(subtag);
  if (SHARED_LANGUAGE) {
    const note = document.querySelector<HTMLElement>('#shared-language')!;
    note.textContent = `This starts from ${nameOf(SHARED_LANGUAGE)}. Change only what's different here. If someone else translates that, load their file first.`;
    note.hidden = false;
  }
  if (DESCRIBED_IN) return;
  for (const part of document.querySelectorAll<HTMLElement>('[data-needs-descriptions]')) part.hidden = true;
  document.querySelector<HTMLElement>('#no-descriptions')!.hidden = false;
  controlsPart.open = true;
}

async function startDescriptions(language: LangTag): Promise<void> {
  await chart.waitForManifest();
  const model = chart.paraState.model!;
  manifest = await (await fetch(DATA_URL)).json();
  // As the chart does with its data (forcecharttype)
  manifest.jim.datasets[0].representation.subtype = CHART.type;
  terms = termsOf(manifest, (word) => englishPlural(model, word));
  const everything = await descriptionsOf(model);
  const englishTable = phraseTable(model, 'en');
  english = phrasesIn(englishTable);
  for (const [id, plural] of Object.entries(pluralsMade(model, 'en'))) {
    english.set(pluralIdOf(id), plural);
  }
  const englishPhrases = new LivePhrases(englishTable);
  englishTexts = await traceUseful(everything, englishPhrases);
  descriptions = everything.filter(({ id }) => englishTexts.has(id));
  // After the English descriptions are made: translating a kind of English
  // changes the same phrases, and the originals are shown beside them
  phrases = new LivePhrases(phraseTable(model, language), pluralsMade(model, language));
  usePlurals(model, language, (word) => phrases.pluralOf(word) ?? termPlural(word, termsInUse()));

  // What was saved is checked like anything typed
  for (const [id, text] of Object.entries(shared)) {
    if (phrases.get(id) !== undefined && problemsWithText(id, text).length === 0) phrases.startFrom(id, text);
  }
  for (const [id, text] of Object.entries(drafts)) {
    if (phrases.get(id) !== undefined) change(id, text);
  }
  await update();
}

const problemsWithText = (id: string, text: string) =>
  problemsToFix(english.get(id)!, phrases.original(id)!, text);

/** Use a phrase, unless there's a problem with it */
function change(id: string, text: string): void {
  if (problemsWithText(id, text).length > 0) {
    rejected.set(id, text);
  } else {
    rejected.delete(id);
    phrases.set(id, text);
  }
}

/** Go back to a phrase as it was before any changes. Not checked: it was in use already. */
function useOriginal(id: string): void {
  rejected.delete(id);
  phrases.set(id, phrases.original(id)!);
}

/** Make every description again, one at a time: tracing needs that (LivePhrases.trace()) */
async function update(): Promise<void> {
  for (const { id, make } of descriptions) {
    const traced = await phrases.trace(() => make(DESCRIBED_IN!));
    texts.set(id, traced);
    addToOutline(outline, traced.ranges);
  }
  await chart.api.chartInfo.refreshDescriptions();
  renderAll();
}

// Updates wait for each other, so that two never trace at once
let updating: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
function updateSoon(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    updating = updating.then(update).catch(showError);
  }, PAUSE_MS);
}

function showError(error: unknown): void {
  console.error(error);
  status.textContent = `The descriptions couldn't be made: ${(error as Error).message}`;
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

function renderAll(): void {
  render(descriptions.map(textTemplate), textsElement);
  renderTerms();
  render(childrenIn(outline).map(phraseTemplate), phrasesElement);
  renderControls();
  renderPhrasesLeft();
}

// ---------------------------------------------------------------------------
// How many are left: missing, not used because of a problem, or not marked
// right though they're the same as the English, or from earlier work
// ---------------------------------------------------------------------------

const isLeft = (status?: Status) =>
  status === 'missing' || status === 'same-as-english' || status === 'earlier';

/** The phrases left in these charts, each once. A counted phrase is one, whichever of its forms is left. */
const phrasesLeft = (charts: readonly ChartChoice[]): number =>
  [...new Set(charts.flatMap(phrasesOf))]
    .filter((id) => fieldsOf(id).some((field) => rejected.has(field.id) || isLeft(statusOf(field.id)))).length;

/** For a menu: " (12 left)". Nothing if none are, or until the phrases are ready. */
function leftInCharts(charts: readonly ChartChoice[]): string {
  const count = phrases ? phrasesLeft(charts) : 0;
  return count > 0 ? ` (${count} left)` : '';
}

function renderPhrasesLeft(): void {
  renderTypes();
  renderDatasets(dataMenu.value);
  // A kind of English has only its differences, so nothing's left in it
  phrasesLeftElement.textContent = IS_ENGLISH ? ''
    : `${phrasesLeft([CHART])} left in this chart, ${phrasesLeft(CHARTS)} in all`;
}

const pathsUnder = ({ path, children }: PanelNode): string[] =>
  [...(path ? [path] : []), ...children.flatMap(pathsUnder)];
/** The controls and messages left in part of the outline */
const controlsLeft = (nodes: readonly PanelNode[]): string => IS_ENGLISH ? ''
  : `${nodes.flatMap(pathsUnder).filter((path) => {
    const { status, problems } = controlStatus(path);
    return problems.length > 0 || isLeft(status);
  }).length} left`;

function textTemplate({ id, title }: Description): TemplateResult {
  const goal = goalsFor(DESCRIBED_IN!, CHART)[id];
  return html`
    <section aria-labelledby="text-${id}">
      <h3 id="text-${id}">${title}</h3>
      <dl>
        <dt>English</dt>
        <dd>${englishTexts.get(id)!.text}</dd>
        ${goal ? html`<dt>Goal, by a translator</dt><dd lang=${LANGUAGE}>${goal}</dd>` : nothing}
        <dt>${LANGUAGE_NAME} now</dt>
        <dd lang=${LANGUAGE}>${withMark(texts.get(id)!)}</dd>
      </dl>
    </section>`;
}

/** A description, with the phrase that has focus marked. As text, never HTML. */
function withMark({ text, ranges, isPlaced }: TracedText) {
  if (!isPlaced) return text;
  const parts: unknown[] = [];
  let position = 0;
  for (const { id, start, end } of ranges) {
    if (id !== focused || start < position || start === end) continue;
    parts.push(text.slice(position, start), html`<mark>${text.slice(start, end)}</mark>`);
    position = end;
  }
  return [...parts, text.slice(position)];
}

/** One of a phrase's text boxes: a counted phrase has one for each form, and others only one */
interface Field {
  id: string;
  /** For a form, a number it goes with */
  count?: number;
}

const fieldsOf = (id: string): Field[] => COUNTED.includes(id)
  ? [{ id, count: 1 }, { id: pluralIdOf(id), count: 21 }]
  : [{ id }];

const problemsWith = (id: string) =>
  rejected.has(id) ? problemsWithText(id, rejected.get(id)!) : [];
/** Whether it's from the language this one starts from: changed there, or marked right */
const isFromShared = (id: string) => [shared[id], sharedRight[id]].includes(phrases.get(id)!);
/**
 * Whether its translator has to say it's right: it's the same as the English,
 * or ChartSignal's own translation, which nobody has checked here
 */
const needsRight = (id: string) => !IS_ENGLISH && hasWords(english.get(id)!)
  && sharedRight[id] !== phrases.get(id)
  && (isStillEnglish(english.get(id)!, phrases.get(id)!)
    || (phrases.get(id) === phrases.original(id) && !isFromShared(id)));
const isRight = (id: string) => right[id] === phrases.get(id);
const statusOf = (id: string): Status | undefined =>
  IS_ENGLISH || !hasWords(english.get(id)!) ? undefined
    : needsRight(id) && !isRight(id)
      ? (isStillEnglish(english.get(id)!, phrases.get(id)!) ? 'same-as-english' : 'earlier')
    : isFromShared(id) ? 'shared-language'
    : undefined;

function phraseTemplate(id: string): TemplateResult {
  const fields = fieldsOf(id);
  const isCounted = fields.length > 1;
  const problems = fields.flatMap(({ id, count }) => {
    const found = problemsWith(id);
    return found.length > 0 ? [`${count ? `${count} …: ` : ''}Not used yet. ${found.join(' ')}`] : [];
  });
  const toCheck = fields.map((field) => field.id).filter(needsRight);
  const parts = childrenIn(outline, id);
  const isInUse = [...texts.values()].some(({ ranges }) =>
    ranges.some((range) => fields.some((field) => field.id === range.id)));
  return html`
    <li class="phrase">
      ${isCounted ? html`
        <strong id="name-${id}">${id}</strong>
        <div class="forms" role="group" aria-labelledby="name-${id}">
          ${fields.map((field) => html`
            <label for="phrase-${field.id}">${field.count} …</label>
            ${fieldTemplate(field.id, id)}`)}
        </div>` : html`
        <label id="name-${id}" for="phrase-${id}">${id}</label>
        <p id="english-${id}">${english.get(id)}</p>
        ${fieldTemplate(id, id)}`}
      <dl id="examples-${id}">
        ${isCounted ? html`
          ${examplesTemplate('English', 'en', fields.map(({ id, count }) => ({ text: `${count} ${english.get(id)}` })))}
          ${examplesTemplate(LANGUAGE_NAME, LANGUAGE, fields.map(({ id, count }) =>
            ({ text: `${count} ${phrases.get(id)}`, status: statusOf(id) })))}` : html`
          ${examplesTemplate('English', 'en', examplesOf(id, englishTexts.values()).map((text) => ({ text })))}
          ${examplesTemplate(LANGUAGE_NAME, LANGUAGE, examplesOf(id, texts.values()).map((text) =>
            ({ text, status: statusOf(id) })))}`}
      </dl>
      ${toCheck.length > 0 && problems.length === 0 ? rightTemplate(toCheck, id, toCheck.every(isRight)) : nothing}
      <p id="problems-${id}">${problems.length > 0
        ? problems.join(' ')
        : isInUse ? nothing : 'Not in these descriptions now.'}</p>
      ${parts.length > 0 ? html`<ul>${parts.map(phraseTemplate)}</ul>` : nothing}
    </li>`;
}

/** The checkbox that says texts are right, though they're the same as the English, or from earlier work */
function rightTemplate(
  ids: readonly string[], nameId: string, areRight: boolean, text?: string,
): TemplateResult {
  return html`
    <label class="right">
      <input type="checkbox" aria-describedby="name-${nameId}" .checked=${areRight}
        @change=${(event: Event) => markRight(ids, (event.target as HTMLInputElement).checked, text)}>
      This is right
    </label>`;
}

/** The text box for a phrase, or for one form of the phrase `mainId` */
function fieldTemplate(id: string, mainId: string): TemplateResult {
  return html`
    <textarea id="phrase-${id}" lang=${LANGUAGE} rows="2" spellcheck="true"
      aria-describedby="english-${mainId} examples-${mainId} problems-${mainId}"
      aria-invalid=${problemsWith(id).length > 0}
      .value=${rejected.get(id) ?? phrases.get(id)!}
      @focus=${() => { focused = id; renderAll(); }}
      @input=${(event: Event) => edit(id, (event.target as HTMLTextAreaElement).value)}
    ></textarea>
    ${beforeTemplate(`phrase-${id}`, mainId, phrases.original(id), rejected.get(id) ?? phrases.get(id)!, english.get(id)!,
      () => {
        delete drafts[id];
        save('');
        useOriginal(id);
        renderAll();
        updateSoon();
      })}`;
}

/**
 * The translation there was before this one was changed, and a button to go
 * back to it. Nothing if it wasn't changed, or if there was only the English,
 * which is there already.
 */
function beforeTemplate(
  fieldId: string, nameId: string, before: string | undefined, now: string, english: string, restore: () => void,
) {
  if (before === undefined || before === now || before === english) return nothing;
  const goBack = () => {
    restore();
    // The button is gone now
    document.getElementById(fieldId)?.focus();
  };
  return html`
    <p class="before">Before: <span lang=${LANGUAGE}>${before}</span>
      <button type="button" aria-describedby="name-${nameId}" @click=${goBack}>Restore</button></p>`;
}

// ---------------------------------------------------------------------------
// Dataset terms
// ---------------------------------------------------------------------------

/** The terms that are filled in, and have nothing wrong with them */
const termsInUse = () => Object.fromEntries(terms.flatMap(({ id, english }) => {
  const text = termTexts[id]?.trim();
  return text && checkTerm(english, text).length === 0 ? [[id, text]] : [];
}));

function renderTerms(): void {
  render(terms.map(termTemplate), termsElement);
}

function termTemplate({ id, english, where }: Term): TemplateResult {
  const text = termTexts[id] ?? '';
  const problems = checkTerm(english, text);
  return html`
    <li class="phrase">
      <label for="term-${id}">${english}</label>
      <p id="where-${id}">${where}</p>
      <textarea id="term-${id}" lang=${LANGUAGE} rows="1" spellcheck="true"
        aria-describedby="where-${id} term-problems-${id}"
        aria-invalid=${problems.length > 0}
        .value=${text}
        @input=${(event: Event) => editTerm(id, (event.target as HTMLTextAreaElement).value)}
        @change=${() => void reloadChart().catch(showError)}
      ></textarea>
      <p id="term-problems-${id}">${problems.length > 0 ? `Not used yet. ${problems.join(' ')}` : nothing}</p>
    </li>`;
}

function editTerm(id: string, text: string): void {
  termTexts[id] = text;
  renderTerms();
  useTerms();
}

/** The page's descriptions change while a term is typed */
function useTerms(): void {
  // In turn with the updates, which read these
  updating = updating.then(async () => {
    const everything = await descriptionsOf(modelFromInlineManifest(withTerms(manifest, termsInUse())));
    descriptions = everything.filter(({ id }) => englishTexts.has(id));
    updateSoon();
  }).catch(showError);
}

/** The chart changes when the field is left, since it has to load its data again. It keeps its settings. */
async function reloadChart(): Promise<void> {
  updating = updating.catch(showError).then(() => chart.runLoader(
    JSON.stringify(withTerms(manifest, termsInUse())), 'content', true, undefined, false, chart.config));
  await updating;
}

// ---------------------------------------------------------------------------
// The Control Panel's text, and system messages
// ---------------------------------------------------------------------------

/** The tab, or other group, that's open. Only its fields are on the page, since there are hundreds. */
let openGroup: string | undefined;

function renderControls(): void {
  render(PANEL_OUTLINE.map((node) => html`
    <!-- The same name: opening one closes the others -->
    <details name="tab" @toggle=${(event: Event) => toggleGroup(node, event.target as HTMLDetailsElement)}>
      <summary><span>${node.title ?? englishAt(node.path!)}</span> <span class="left">${controlsLeft([node])}</span></summary>
      ${openGroup !== node.key ? nothing : html`
        <ul class="phrases">${node.path ? controlTemplate(node) : node.children.map(controlTemplate)}</ul>`}
    </details>`), controlsElement);
  controlsLeftElement.textContent = controlsLeft(PANEL_OUTLINE);
}

function toggleGroup({ key, tab }: PanelNode, { open }: HTMLDetailsElement): void {
  if (open) openGroup = key;
  else if (openGroup === key) openGroup = undefined;
  renderControls();
  // Show the tab that's being translated
  if (open && tab) void chart.ready.then(() => chart.controlPanel.showTab(tab));
}

controlsPart.addEventListener('toggle', () => {
  if (controlsPart.open && openGroup === undefined) controlsElement.querySelector('details')!.open = true;
});

function controlTemplate(node: PanelNode): TemplateResult {
  const { path, title, children } = node;
  return html`
    <li class="phrase">
      ${path ? controlFieldTemplate(node, path) : html`<strong>${title}</strong>`}
      ${children.length > 0 ? html`<ul>${children.map(controlTemplate)}</ul>` : nothing}
    </li>`;
}

/** The text for a control or message now, and what its translator may need to know about it */
function controlStatus(path: string) {
  const english = englishAt(path)!;
  // An empty field stays empty while it's being typed in (leaveControl())
  const found = drafts[path] === undefined ? translationFor(path, drafts, earlier) : undefined;
  // A kind of English starts from the English, since most of it is the same
  const text = drafts[path] ?? found?.text ?? (IS_ENGLISH ? english : '');
  const places = placesWithSameText(path);
  const isRight = places.some((place) => right[place] === text);
  // Or it was marked right in the language this one starts from
  const isRightThere = places.some((place) => sharedRight[place] === text);
  const isSame = !IS_ENGLISH && text === english && !isRightThere;
  const isFromThere = found?.from === 'earlier' && (shared[path] === text || isRightThere);
  const isEarlier = found?.from === 'earlier' && !isFromThere;
  const status: Status | undefined = text.trim() === '' ? 'missing'
    : isFromThere ? 'shared-language'
    : isEarlier && !isRight ? 'earlier'
    : isSame && !isRight ? 'same-as-english'
    : found?.from === 'shared' ? 'shared'
    : undefined;
  return { english, text, problems: checkControlText(english, text), places, isRight, needsRight: isSame || isEarlier, status };
}

function controlFieldTemplate({ key, when }: PanelNode, path: string): TemplateResult {
  const { english, text, problems, places, isRight, needsRight, status } = controlStatus(path);
  // Only the places that say the same: earlier work has different texts for
  // some that have the same English, and each is checked on its own
  const samePlaces = () => places.filter((place) => right[place] === text || controlStatus(place).text === text);
  return html`
    <label id="name-${key}" for="text-${key}">${english}</label>
    <span id="status-${key}" class=${status ?? nothing}>${status ? iconTemplate(status) : nothing}</span>
    ${when ? html`<p id="when-${key}">${when}</p>` : nothing}
    <textarea id="text-${key}" lang=${LANGUAGE} rows="1" spellcheck="true"
      aria-describedby="status-${key} when-${key} problems-${key}"
      aria-invalid=${problems.length > 0}
      .value=${text}
      @input=${(event: Event) => editControl(path, (event.target as HTMLTextAreaElement).value)}
      @change=${() => leaveControl(path)}
    ></textarea>
    ${beforeTemplate(`text-${key}`, key, textWithoutChange(path), text, english, () => {
      delete drafts[path];
      save('');
      renderControls();
      refreshControls(chart.controlPanel);
    })}
    ${needsRight ? rightTemplate(samePlaces(), key, isRight, text) : nothing}
    <p id="problems-${key}">${problems.length > 0 ? `Not used yet. ${problems.join(' ')}` : nothing}</p>`;
}

/**
 * What a place would say without its own change, which is what Restore goes
 * back to: its earlier translation, or one it shares. Undefined if the change
 * isn't its own: then it's restored in the place it was made.
 */
function textWithoutChange(path: string): string | undefined {
  if (drafts[path] === undefined) return undefined;
  const { [path]: _, ...others } = drafts;
  return translationFor(path, others, earlier)?.text;
}

function editControl(path: string, text: string): void {
  drafts[path] = text;
  save('');
  renderControls();
  refreshControls(chart.controlPanel);
}

/** A place left empty goes back to its earlier translation, or the one it shares, if there's one */
function leaveControl(path: string): void {
  if (drafts[path] !== '') return;
  delete drafts[path];
  save('');
  renderControls();
}

/** What a translator may need to know about a phrase: an icon after it, and what the icon means */
const STATUSES = {
  'missing': { icon: '?', text: 'Missing' },
  'same-as-english': { icon: '=', text: 'Same as English' },
  'earlier': { icon: '✎', text: 'From earlier work: please check it' },
  'shared-language': { icon: '↑', text: SHARED_LANGUAGE ? `From ${nameOf(SHARED_LANGUAGE)}` : '' },
  'shared': { icon: '↔', text: 'From another place with the same English' },
} as const;
type Status = keyof typeof STATUSES;

/** What a phrase says in the chart, for people who don't read code: a list, if it's more than one thing */
function examplesTemplate(title: string, lang: string, examples: { text: string; status?: Status }[]) {
  if (examples.length === 0) return nothing;
  const items = examples.map(({ text, status }) =>
    html`<span class=${status ?? nothing}>${text}${status ? iconTemplate(status) : nothing}</span>`);
  return html`
    <dt>${title}:</dt>
    <dd lang=${lang}>${items.length === 1
      ? items[0]
      : html`<ul>${items.map((item) => html`<li>${item}</li>`)}</ul>`}</dd>`;
}

function iconTemplate(status: Status): TemplateResult {
  const { icon, text } = STATUSES[status];
  // The text is always there for screen readers; hovering shows it (localization.css)
  return html` <span class="status" lang="en"><span aria-hidden="true">${icon}</span><span>${text}</span></span>`;
}

function edit(id: string, text: string): void {
  drafts[id] = text;
  save('');
  change(id, text);
  renderAll();
  updateSoon();
}

/** `text` is what's right, for a control; a phrase's own text is what's in use */
function markRight(ids: readonly string[], areRight: boolean, text?: string): void {
  for (const id of ids) {
    if (areRight) right[id] = text ?? phrases.get(id)!;
    else delete right[id];
  }
  save('');
  if (DESCRIBED_IN) renderAll();
  else renderControls();
}

/**
 * Save what was changed in this tab. Another tab may have the same language
 * open, with another chart, so this doesn't replace the rest (mergeWork()).
 */
function save(message: string): void {
  const { work, others, conflicts } = mergeWork(savedWork, { changed: drafts, right }, loadWork(LANGUAGE));
  if (!saveWork(LANGUAGE, work)) {
    status.textContent = 'This browser isn\'t saving your changes.';
    return;
  }
  savedWork = work;
  takeIn(others);
  const conflict = conflicts.find(({ part, text }) => part === 'changed' && text !== undefined);
  // As text, never HTML
  status.textContent = conflict
    ? `This was changed in another tab too, to “${conflict.text}”. Yours is saved instead.`
    : message;
}

/** Show what another tab saved, and keep what was changed here and isn't saved yet */
function readSaved(): void {
  const now = loadWork(LANGUAGE);
  const { others } = mergeWork(savedWork, { changed: drafts, right }, now);
  // Only what's taken in, so that the next save still knows what this tab changed
  for (const { part, id, text } of others) {
    if (text === undefined) delete savedWork[part][id];
    else savedWork[part][id] = text;
  }
  takeIn(others);
}

function takeIn(others: readonly OtherChange[]): void {
  if (others.length === 0) return;
  for (const { part, id, text } of others) {
    const drafted = part === 'changed' ? drafts : right;
    if (text === undefined) delete drafted[id];
    else drafted[id] = text;
    if (part === 'changed' && phrases?.get(id) !== undefined) {
      if (text === undefined) useOriginal(id);
      else change(id, text);
    }
  }
  refreshControls(chart.controlPanel);
  if (phrases) {
    renderAll();
    updateSoon();
  } else {
    renderControls();
  }
}

// Another tab saved something. No key means that everything was removed.
window.addEventListener('storage', ({ key }) => {
  if (key === null || key === keyFor(LANGUAGE)) readSaved();
  if (SHARED_LANGUAGE && key === keyFor(SHARED_LANGUAGE)) {
    status.textContent = `${nameOf(SHARED_LANGUAGE)} was changed in another tab. Reload this page to start from it.`;
  }
});
// The Back button can bring this page back as it was, without those events
window.addEventListener('pageshow', ({ persisted }) => { if (persisted) readSaved(); });

downloadButton.addEventListener('click', () => {
  readSaved();
  const file = translationFile(LANGUAGE, { changed: withSharedTexts(drafts, earlier), right }, {
    english: (id) => english.get(id) ?? englishAt(id),
    original: (id) => phrases?.original(id) ?? earlier[id] ?? (IS_ENGLISH ? englishAt(id) : undefined),
    check: (id, source, text) => phrases?.original(id) === undefined
      ? checkControlText(source, text) : problemsWithText(id, text),
  });
  const count = Object.keys(file.phrases).length;
  if (count > 0) download(file);
  status.textContent = count > 0
    ? `Downloaded ${count} ${count === 1 ? 'phrase' : 'phrases'}.`
    : 'There\'s nothing to download yet.';
});

// The button opens the browser's own way to choose a file
loadButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const [file] = fileInput.files ?? [];
  if (!file) return;
  void file.text().then(loadFile).catch(() => { status.textContent = 'That file couldn\'t be read.'; });
  // So that the same file can be chosen again
  fileInput.value = '';
});

/**
 * Add a downloaded file to what's saved for its language: this one, or the
 * one this starts from. Then start again, since both are read at the start.
 */
function loadFile(contents: string): void {
  const file = readTranslationFile(contents);
  if (!file || !TAGS.includes(file.language)) {
    status.textContent = 'That isn\'t a file from this page.';
    return;
  }
  const { language } = file;
  const name = nameOf(language);
  if (language !== LANGUAGE && language !== SHARED_LANGUAGE) {
    status.textContent = `That file is for ${name}. Change the language first.`;
    return;
  }
  const count = Object.keys(file.phrases).length;
  if (count === 0) {
    status.textContent = 'There\'s nothing in that file.';
    return;
  }
  const merge = () => withFile(file, loadWork(language), language === LANGUAGE ? earlier : earlierTexts(language));
  // Another tab can save while the question is open. So what's saved is read
  // again after it, and it's asked again if the answer was about other changes.
  let { work, replaced } = merge();
  let agreed = '{}';
  while (JSON.stringify(replaced) !== agreed) {
    agreed = JSON.stringify(replaced);
    const replacedCount = Object.keys(replaced).length;
    if (replacedCount > 0 && !confirm(
      `This replaces ${replacedCount} saved ${replacedCount === 1 ? 'change' : 'changes'} to ${name}. Load the file?`)) return;
    ({ work, replaced } = merge());
  }
  if (!saveWork(language, work)) {
    status.textContent = 'This browser isn\'t saving changes, so the file can\'t be loaded.';
    return;
  }
  try {
    sessionStorage.setItem(LOADED_KEY, `Loaded ${count} ${count === 1 ? 'phrase' : 'phrases'} for ${name}.`);
  } catch { /* It's loaded, and only the message is lost */ }
  location.reload();
}

restoreButton.addEventListener('click', () => {
  if (!confirm('Remove all your changes on this page?')) return;
  // What other tabs saved, too
  readSaved();
  for (const id of Object.keys(drafts)) {
    if (phrases?.get(id) !== undefined) useOriginal(id);
    delete drafts[id];
  }
  for (const id of Object.keys(right)) delete right[id];
  for (const id of Object.keys(termTexts)) delete termTexts[id];
  rejected.clear();
  save('Your changes are removed.');
  refreshControls(chart.controlPanel);
  if (!DESCRIBED_IN) return renderControls();
  renderAll();
  useTerms();
  void reloadChart().catch(showError);
});

start().catch(showError);
