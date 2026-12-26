// THE LOCALIZATION TOOL, STEP 1: one line chart, described in German, with the
// phrases its descriptions are made of. Changing a phrase changes the chart.
// Plan: _ignore/ai/claude/localization-tool-plan.md
import { LANGUAGE } from './language'; // first: see there
import '../../../lib/index';
import { html, nothing, render, type TemplateResult } from 'lit';
import { descriptionsOf, phraseTable, type Description } from './descriptions';
import { loadDrafts, saveDrafts } from './drafts';
import { GOALS } from './goals';
import {
  addToOutline, checkPhrase, childrenIn, examplesOf, isStillEnglish, LivePhrases, phrasesIn,
  type Outline, type TracedText,
} from './phrases';

/** How long after the last keystroke the descriptions change */
const PAUSE_MS = 400;

const chart = document.querySelector('para-chart')!;
const textsElement = document.querySelector<HTMLElement>('#texts')!;
const phrasesElement = document.querySelector<HTMLElement>('#phrases')!;
const status = document.querySelector<HTMLElement>('#tool-status')!;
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
const drafts = loadDrafts(LANGUAGE);
/** Phrases that are right as they are, though they're the same as the English */
const right = loadDrafts(LANGUAGE, 'right');
let focused: string | undefined;

async function start(): Promise<void> {
  await chart.ready;
  await chart.waitForManifest();
  const model = chart.paraState.model!;
  descriptions = descriptionsOf(model);
  const englishTable = phraseTable(model, 'en');
  english = phrasesIn(englishTable);
  phrases = new LivePhrases(phraseTable(model, LANGUAGE));
  const englishPhrases = new LivePhrases(englishTable);
  for (const { id, make } of descriptions) {
    englishTexts.set(id, await englishPhrases.trace(() => make('en')));
  }

  // What was saved is checked like anything typed
  for (const [id, text] of Object.entries(drafts)) {
    if (phrases.get(id) !== undefined) change(id, text);
  }
  await update();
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
  render(childrenIn(outline).map(phraseTemplate), phrasesElement);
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

function phraseTemplate(id: string): TemplateResult {
  const text = rejected.get(id) ?? phrases.get(id)!;
  const problems = rejected.has(id) ? checkPhrase(english.get(id)!, text) : [];
  const stillEnglish = isStillEnglish(english.get(id)!, phrases.get(id)!);
  const isRight = right[id] === phrases.get(id);
  const parts = childrenIn(outline, id);
  const isInUse = [...texts.values()].some(({ ranges }) => ranges.some((range) => range.id === id));
  return html`
    <li class="phrase">
      <label id="name-${id}" for="phrase-${id}">${id}</label>
      <p id="english-${id}">${english.get(id)}</p>
      <textarea id="phrase-${id}" lang=${LANGUAGE} rows="2" spellcheck="true"
        aria-describedby="english-${id} examples-${id} problems-${id}"
        aria-invalid=${problems.length > 0}
        .value=${text}
        @focus=${() => { focused = id; renderAll(); }}
        @input=${(event: Event) => edit(id, (event.target as HTMLTextAreaElement).value)}
      ></textarea>
      <dl id="examples-${id}">
        ${examplesTemplate('English', 'en', examplesOf(id, englishTexts.values()))}
        ${examplesTemplate('German', LANGUAGE, examplesOf(id, texts.values()),
          stillEnglish && !isRight ? 'same-as-english' : undefined)}
      </dl>
      ${stillEnglish && problems.length === 0 ? html`
        <label class="right">
          <input type="checkbox" aria-describedby="name-${id}" .checked=${isRight}
            @change=${(event: Event) => markRight(id, (event.target as HTMLInputElement).checked)}>
          This is right
        </label>` : nothing}
      <p id="problems-${id}">${problems.length > 0
        ? `Not used yet. ${problems.join(' ')}`
        : isInUse ? nothing : 'Not in these descriptions now.'}</p>
      ${parts.length > 0 ? html`<ul>${parts.map(phraseTemplate)}</ul>` : nothing}
    </li>`;
}

/** What a translator may need to know about a phrase: an icon after it, and what the icon means */
const STATUSES = {
  'same-as-english': { icon: '=', text: 'Same as English' },
} as const;
type Status = keyof typeof STATUSES;

/** What a phrase says in the chart, for people who don't read code: a list, if it's more than one thing */
function examplesTemplate(title: string, lang: string, examples: string[], status?: Status) {
  if (examples.length === 0) return nothing;
  const items = examples.map((example) => html`${example}${status ? iconTemplate(status) : nothing}`);
  return html`
    <dt>${title}:</dt>
    <dd lang=${lang} class=${status ?? nothing}>${items.length === 1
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

function markRight(id: string, isRight: boolean): void {
  if (isRight) right[id] = phrases.get(id)!;
  else delete right[id];
  save('');
  renderAll();
}

function save(message: string): void {
  const isSaved = saveDrafts(LANGUAGE, drafts) && saveDrafts(LANGUAGE, right, 'right');
  status.textContent = isSaved
    ? message
    : 'This browser isn\'t saving your changes.';
}

restoreButton.addEventListener('click', () => {
  if (!confirm('Remove all your changes on this page?')) return;
  for (const id of Object.keys(drafts)) {
    if (phrases.get(id) !== undefined) phrases.set(id, phrases.original(id)!);
    delete drafts[id];
  }
  for (const id of Object.keys(right)) delete right[id];
  rejected.clear();
  save('Your changes are removed.');
  renderAll();
  updateSoon();
});

start().catch(showError);
