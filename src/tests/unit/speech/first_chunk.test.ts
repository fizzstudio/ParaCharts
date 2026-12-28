// SHORT FIRST CHUNK (first_chunk.ts): a long first sentence is split so the
// first audio comes sooner, between phrases where possible, with offsets
// that still point at each chunk's text; the silence where pieces join is
// trimmed
import { describe, it, expect } from 'vitest';
import { cutPoint, splitFirstSentence, seamTrim, silenceAtEnds, FIRST_CHUNK_LIMITS, JOIN_GAP, LEAD_KEEP, type Sentence } from '../../../../lib/speech/hosted/first_chunk';

// Each chunk's offset must point at its text in the original
const aligned = (source: string, chunks: Sentence[]) =>
  chunks.every(c => source.slice(c.offset, c.offset + c.text.length) === c.text);

describe('the short first chunk', () => {
  it('leaves a short first sentence whole', () => {
    const s = [{ offset: 0, text: 'Sales rose in March.' }, { offset: 21, text: 'Then fell.' }];
    expect(splitFirstSentence(s)).toEqual(s);
  });

  it('splits after the last clause break that fits', () => {
    const text = 'This is a line chart of monthly sales, with 12 points from January to December, '
      + 'and one series named Sales, which rises through the year before falling sharply in the last quarter.';
    const chunks = splitFirstSentence([{ offset: 0, text }]);
    expect(chunks[0].text).toBe('This is a line chart of monthly sales,');
    expect(chunks[0].text.length).toBeLessThanOrEqual(FIRST_CHUNK_LIMITS[0]);
    expect(chunks[1].text.length).toBeLessThanOrEqual(FIRST_CHUNK_LIMITS[1]);
    expect(chunks.map(c => c.text).join(' ')).toBe(text);
    expect(aligned(text, chunks)).toBe(true);
  });

  it('without a clause break, cuts before a word that starts a phrase', () => {
    const text = 'Monthly sales of the three largest product lines across every region in the year 2024';
    expect(text.slice(cutPoint(text, 50)).trimStart()).toMatch(/^across /);
  });

  it("cuts Doug's example between phrases, running a little long to reach one", () => {
    // Was cut at "passenger | car sales", heard as a pause mid-phrase
    const text = 'This line chart compares the numbers of passenger car sales in different nations over time from 2005 to 2018.';
    const chunks = splitFirstSentence([{ offset: 0, text }]);
    expect(chunks.map(c => c.text)).toEqual([
      'This line chart compares the numbers of passenger car sales',
      'in different nations over time from 2005 to 2018.',
    ]);
    expect(chunks.map(c => !!c.joinsNext)).toEqual([true, false]);
  });

  it("doesn't cut before a word that binds to the one before (\"of\")", () => {
    const text = 'The numbers of passenger cars sold yearly as reported by the manufacturers themselves';
    expect(text.slice(cutPoint(text, 50)).trimStart()).toMatch(/^by /);
  });

  it('uses the voice language\'s phrase words', () => {
    const text = 'Las ventas mensuales de coches nuevos de pasajeros crecieron durante todo el periodo';
    expect(text.slice(cutPoint(text, 50, 'es-ES')).trimStart()).toMatch(/^durante /);
  });

  it('falls back to any space when there is no clause or phrase break', () => {
    const text = 'Monthly sales of the three largest product lines of every region of the year 2024';
    const at = cutPoint(text, 50);
    expect(text[at]).toBe(' ');
    expect(at).toBeLessThanOrEqual(50);
  });

  it('keeps numbers and times whole', () => {
    const text = 'Revenue reached 1,234,567 dollars at 10:30 in the morning on the first trading day of the year';
    const chunks = splitFirstSentence([{ offset: 0, text }]);
    for (const c of chunks) expect(c.text).not.toMatch(/(^|\D)[,:]\d|\d[,:]$/);
    expect(chunks.map(c => c.text).join(' ')).toBe(text);
  });

  it('keeps offsets aligned when the sentence starts partway into the text', () => {
    const source = 'Note.   ' + 'The chart shows rainfall in four cities, measured monthly over two years, '
      + 'with Seattle the wettest by far and Phoenix the driest in every single month of both years.';
    const first = { offset: 8, text: source.slice(8) };
    const chunks = splitFirstSentence([first, { offset: 200, text: 'Later.' }]);
    expect(chunks.length).toBe(4);
    expect(aligned(source, chunks.slice(0, 3))).toBe(true);
    expect(chunks[3]).toEqual({ offset: 200, text: 'Later.' });
  });

  it("doesn't split off a tiny piece", () => {
    // The only cuts would leave a few characters on one side
    expect(cutPoint('A, ' + 'x'.repeat(60), 50)).toBe(-1);
    expect(cutPoint('x'.repeat(60) + ' end', 50)).toBe(-1);
    // The last spaces leave too little after them, so an earlier one is used
    expect(cutPoint('Supercalifragilisticexpialidocious plus more words here', 50)).toBe(39);
  });

  it('handles no sentences', () => {
    expect(splitFirstSentence([])).toEqual([]);
  });
});

describe('joining the pieces', () => {
  // Measured silence at each end, as in Doug's log: the end's is mostly in
  // the last word, not the model's pad
  const silence: [number, number] = [0.32, 0.445];

  it('measures the silence at each end of the audio', () => {
    // 10 samples per second: 3 silent, 4 sound, 2 near-silent
    const wave = [0, 0.001, -0.005, 0.2, -0.3, 0.1, 0.05, 0.002, 0];
    const [lead, trail] = silenceAtEnds(wave, 10);
    expect(lead).toBeCloseTo(0.3);
    expect(trail).toBeCloseTo(0.2);
    expect(silenceAtEnds([0, 0], 10)).toEqual([0.2, 0]);
  });

  it('keeps all the audio of a whole sentence', () => {
    expect(seamTrim(3, silence, false, false)).toEqual({ start: 0, duration: 3 });
  });

  it('leaves only the join gap of silence where a sentence was cut', () => {
    const first = seamTrim(4, silence, false, true, 0.09);
    expect(first.start).toBe(0);
    expect(0.445 - (4 - first.duration)).toBeCloseTo(0.06);
    const second = seamTrim(4, silence, true, false, 0.09);
    expect(0.32 - second.start).toBeCloseTo(0.03);
    expect(second.start + second.duration).toBeCloseTo(4);
  });

  it('a gap of 0 trims all the measured silence', () => {
    const t = seamTrim(4, silence, true, true, 0);
    expect(t.start).toBeCloseTo(0.32);
    expect(t.duration).toBeCloseTo(4 - 0.32 - 0.445);
  });

  it('keeps only LEAD_KEEP of silence before a reading\'s first word', () => {
    const t = seamTrim(4, silence, false, false, JOIN_GAP, true);
    expect(0.32 - t.start).toBeCloseTo(LEAD_KEEP);
    expect(t.start + t.duration).toBeCloseTo(4);
    const cut = seamTrim(4, silence, false, true, JOIN_GAP, true);
    expect(0.32 - cut.start).toBeCloseTo(LEAD_KEEP);
    expect(0.445 - (4 - cut.start - cut.duration)).toBeCloseTo(JOIN_GAP * 2 / 3);
    // Less silence than LEAD_KEEP: nothing trimmed
    expect(seamTrim(4, [0.01, 0], false, false, JOIN_GAP, true).start).toBe(0);
  });

  it('never trims away the whole piece', () => {
    const t = seamTrim(0.2, [1, 1], true, true);
    expect(t.duration).toBeCloseTo(0.05);
    expect(t.start).toBeGreaterThanOrEqual(0);
  });
});
