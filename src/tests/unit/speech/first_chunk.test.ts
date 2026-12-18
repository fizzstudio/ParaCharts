// SHORT FIRST CHUNK (first_chunk.ts): a long first sentence is split so the
// first audio comes sooner, at clause breaks where possible, with offsets
// that still point at each chunk's text
import { describe, it, expect } from 'vitest';
import { cutPoint, splitFirstSentence, FIRST_CHUNK_LIMITS, type Sentence } from '../../../../lib/speech/hosted/first_chunk';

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

  it('splits between words where there is no clause break', () => {
    const text = 'Monthly sales of the three largest product lines across every region in the year 2024';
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
    // The last space leaves too little after it, so an earlier one is used
    expect(cutPoint('Supercalifragilisticexpialidocious and more words here', 50)).toBe(38);
  });

  it('handles no sentences', () => {
    expect(splitFirstSentence([])).toEqual([]);
  });
});
