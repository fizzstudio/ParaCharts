// THE LOCALIZATION TOOL, A PROTOTYPE: one line chart, described in German, with
// the phrases its descriptions are made of, one tab of its Control Panel, and
// some of its system messages. Changing a text changes the chart.
// Plan: _ignore/ai/claude/localization-tool-plan.md
import { drafts, LANGUAGE } from './language'; // first: see there
import '../../../lib/index';
import { modelFromInlineManifest, type Manifest } from '@fizz/chartsignal-internal';
import { html, nothing, render, type TemplateResult } from 'lit';
import {
  descriptionsOf, englishPlural, phraseTable, pluralsMade, usePlurals, type Description,
} from './descriptions';
import {
  checkControlText, englishAt, placesWithSameText, refreshControls, sharedText, withSharedTexts,
} from './controls';
import { download, translationFile } from './download';
import { loadDrafts, saveDrafts } from './drafts';
import { GOALS } from './goals';
import { PANEL_OUTLINE, type PanelNode } from './panel_outline';
import {
  addToOutline, checkPhrase, childrenIn, COUNTED, examplesOf, isStillEnglish, LivePhrases,
  phrasesIn, pluralIdOf,
  type Outline, type TracedText,
} from './phrases';
import { checkTerm, termPlural, termsOf, withTerms, type Term } from './terms';

/** How long after the last keystroke the descriptions change */
const PAUSE_MS = 400;

const chart = document.querySelector('para-chart')!;
const textsElement = document.querySelector<HTMLElement>('#texts')!;
const phrasesElement = document.querySelector<HTMLElement>('#phrases')!;
const termsElement = document.querySelector<HTMLElement>('#terms')!;
const controlsPart = document.querySelector<HTMLDetailsElement>('#controls-part')!;
const controlsElement = document.querySelector<HTMLElement>('#controls')!;
const status = document.querySelector<HTMLElement>('#tool-status')!;
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const restoreButton = document.querySelector<HTMLButtonElement>('#restore')!;

let descriptions: Description[] = [];
let english: Map<string, string>;
let phrases: LivePhrases;
const englishTexts = new Map<string, TracedText>();
const texts = new Map<string, TracedText>();
/** The phrases to list. One that's no longer used stays, so none disappears while it's being changed. */
const outline: Outline = new Map();
/** What's in the text boxes that isn't in use, because of a problem */
const rejected = new Map<string, string>();
/** Phrases that are right as they are, though they're the same as the English */
const right = loadDrafts(LANGUAGE, 'right');
let focused: string | undefined;
/** The chart's data as it came, the words in it, and what's typed for them. Only here: they aren't saved. */
let manifest: Manifest;
let terms: Term[] = [];
const termTexts: Record<string, string> = {};

async function start(): Promise<void> {
  await chart.ready;
  await chart.waitForManifest();
  const model = chart.paraState.model!;
  manifest = await (await fetch(chart.manifest)).json();
  terms = termsOf(manifest, (word) => englishPlural(model, word));
  descriptions = descriptionsOf(model);
  const englishTable = phraseTable(model, 'en');
  english = phrasesIn(englishTable);
  for (const [id, plural] of Object.entries(pluralsMade(model, 'en'))) {
    english.set(pluralIdOf(id), plural);
  }
  phrases = new LivePhrases(phraseTable(model, LANGUAGE), pluralsMade(model, LANGUAGE));
  usePlurals(model, LANGUAGE, (word) => phrases.pluralOf(word) ?? termPlural(word, termsInUse()));
  const englishPhrases = new LivePhrases(englishTable);
  for (const { id, make } of descriptions) {
    englishTexts.set(id, await englishPhrases.trace(() => make('en')));
  }

  // What was saved is checked like anything typed
  for (const [id, text] of Object.entries(drafts)) {
    if (phrases.get(id) !== undefined) change(id, text);
  }
  await update();
  downloadButton.disabled = false;
  restoreButton.disabled = false;
}

/** Use a phrase, unless there's a problem with it */
function change(id: string, text: string): void {
  if (checkPhrase(english.get(id)!, text).length > 0) {
    rejected.set(id, text);
  } else {
    rejected.delete(id);
    phrases.set(id, text);
  }
}

/** Make every description again, one at a time: tracing needs that (LivePhrases.trace()) */
async function update(): Promise<void> {
  for (const { id, make } of descriptions) {
    const traced = await phrases.trace(() => make(LANGUAGE));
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
}

function textTemplate({ id, title }: Description): TemplateResult {
  const goal = GOALS[id];
  return html`
    <section aria-labelledby="text-${id}">
      <h3 id="text-${id}">${title}</h3>
      <dl>
        <dt>English</dt>
        <dd>${englishTexts.get(id)!.text}</dd>
        ${goal ? html`<dt>Goal, by a translator</dt><dd lang=${LANGUAGE}>${goal}</dd>` : nothing}
        <dt>German now</dt>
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
  rejected.has(id) ? checkPhrase(english.get(id)!, rejected.get(id)!) : [];
const hasEnglish = (id: string) => isStillEnglish(english.get(id)!, phrases.get(id)!);
const isRight = (id: string) => right[id] === phrases.get(id);
const statusOf = (id: string): Status | undefined =>
  hasEnglish(id) && !isRight(id) ? 'same-as-english' : undefined;

function phraseTemplate(id: string): TemplateResult {
  const fields = fieldsOf(id);
  const isCounted = fields.length > 1;
  const problems = fields.flatMap(({ id, count }) => {
    const found = problemsWith(id);
    return found.length > 0 ? [`${count ? `${count} …: ` : ''}Not used yet. ${found.join(' ')}`] : [];
  });
  const sameAsEnglish = fields.map((field) => field.id).filter(hasEnglish);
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
          ${examplesTemplate('German', LANGUAGE, fields.map(({ id, count }) =>
            ({ text: `${count} ${phrases.get(id)}`, status: statusOf(id) })))}` : html`
          ${examplesTemplate('English', 'en', examplesOf(id, englishTexts.values()).map((text) => ({ text })))}
          ${examplesTemplate('German', LANGUAGE, examplesOf(id, texts.values()).map((text) =>
            ({ text, status: statusOf(id) })))}`}
      </dl>
      ${sameAsEnglish.length > 0 && problems.length === 0 ? rightTemplate(sameAsEnglish, id, sameAsEnglish.every(isRight)) : nothing}
      <p id="problems-${id}">${problems.length > 0
        ? problems.join(' ')
        : isInUse ? nothing : 'Not in these descriptions now.'}</p>
      ${parts.length > 0 ? html`<ul>${parts.map(phraseTemplate)}</ul>` : nothing}
    </li>`;
}

/** The checkbox that says texts are right, though they're the same as the English */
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
    ></textarea>`;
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
  descriptions = descriptionsOf(modelFromInlineManifest(withTerms(manifest, termsInUse())));
  updateSoon();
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
      <summary>${node.title ?? englishAt(node.path!)}</summary>
      ${openGroup !== node.key ? nothing : html`
        <ul class="phrases">${node.path ? controlTemplate(node) : node.children.map(controlTemplate)}</ul>`}
    </details>`), controlsElement);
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

function controlFieldTemplate({ key, when }: PanelNode, path: string): TemplateResult {
  const english = englishAt(path)!;
  // An empty field stays empty while it's being typed in (leaveControl())
  const shared = drafts[path] === undefined ? sharedText(path, drafts) : undefined;
  const text = drafts[path] ?? shared ?? '';
  const problems = checkControlText(english, text);
  const isSame = text === english;
  const places = placesWithSameText(path);
  const status: Status | undefined = text.trim() === '' ? 'missing'
    : isSame && !places.some((place) => right[place] === text) ? 'same-as-english'
    : shared !== undefined ? 'shared'
    : undefined;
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
    ${isSame ? rightTemplate(places, key, places.some((place) => right[place] === text), text) : nothing}
    <p id="problems-${key}">${problems.length > 0 ? `Not used yet. ${problems.join(' ')}` : nothing}</p>`;
}

function editControl(path: string, text: string): void {
  drafts[path] = text;
  save('');
  renderControls();
  refreshControls(chart.controlPanel);
}

/** A place left empty goes back to the translation it shares, if there's one */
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
  renderAll();
}

function save(message: string): void {
  const isSaved = saveDrafts(LANGUAGE, drafts) && saveDrafts(LANGUAGE, right, 'right');
  status.textContent = isSaved
    ? message
    : 'This browser isn\'t saving your changes.';
}

downloadButton.addEventListener('click', () => {
  const file = translationFile(LANGUAGE, { changed: withSharedTexts(drafts), right }, {
    english: (id) => english.get(id) ?? englishAt(id),
    original: (id) => phrases.original(id),
    check: (id, english, text) => phrases.original(id) === undefined
      ? checkControlText(english, text) : checkPhrase(english, text),
  });
  const count = Object.keys(file.phrases).length;
  if (count > 0) download(file);
  status.textContent = count > 0
    ? `Downloaded ${count} ${count === 1 ? 'phrase' : 'phrases'}.`
    : 'There\'s nothing to download yet.';
});

restoreButton.addEventListener('click', () => {
  if (!confirm('Remove all your changes on this page?')) return;
  for (const id of Object.keys(drafts)) {
    if (phrases.get(id) !== undefined) phrases.set(id, phrases.original(id)!);
    delete drafts[id];
  }
  for (const id of Object.keys(right)) delete right[id];
  for (const id of Object.keys(termTexts)) delete termTexts[id];
  rejected.clear();
  save('Your changes are removed.');
  renderAll();
  refreshControls(chart.controlPanel);
  useTerms();
  void reloadChart().catch(showError);
});

start().catch(showError);
