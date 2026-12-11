import { describe, it, expect } from 'vitest';
import { fuzzyWords, wordMatches, keywordMatches, fuzzyMatches } from '../../../../lib/control_panel/fuzzy_match';

describe('fuzzyWords', () => {
  it('lowercases, drops accents, and keeps punctuation keys as words', () => {
    expect(fuzzyWords('Go to the Série minimum')).toEqual(['go', 'to', 'the', 'serie', 'minimum']);
    expect(fuzzyWords('Shift+[, End')).toEqual(['shift', '[', 'end']);
    expect(fuzzyWords("Home, ;  '")).toEqual(['home', ';', "'"]);
  });
});

describe('wordMatches', () => {
  it('matches a start of a word', () => {
    expect(wordMatches('son', 'sonification')).toBe(true);
    expect(wordMatches('min', 'minimum')).toBe(true);
    expect(wordMatches('x', 'max')).toBe(false);
  });

  it('matches words sharing a long stem', () => {
    expect(wordMatches('annotate', 'annotation')).toBe(true);
    expect(wordMatches('selected', 'selection')).toBe(true);
    expect(wordMatches('anno', 'another')).toBe(false);
  });

  it('allows one typo in longer words', () => {
    expect(wordMatches('sonfication', 'sonification')).toBe(true);
    expect(wordMatches('minumum', 'minimum')).toBe(true);
    expect(wordMatches('maxmium', 'maximum')).toBe(true);
    // ...also while still typing
    expect(wordMatches('sonfi', 'sonification')).toBe(true);
    // ...but not in short words, where it matches too much
    expect(wordMatches('tabe', 'table')).toBe(false);
  });
});

describe('fuzzyMatches', () => {
  it('needs every query word, in any order', () => {
    expect(fuzzyMatches('chart max', 'Go to the chart maximum')).toBe(true);
    expect(fuzzyMatches('maximum chart', 'Go to the chart maximum')).toBe(true);
    expect(fuzzyMatches('chart max', 'Go to the series maximum')).toBe(false);
  });

  it('matches everything for an empty query', () => {
    expect(fuzzyMatches('  ', 'anything')).toBe(true);
  });

  it('searches several texts, e.g. the label, keys and everyday words', () => {
    const row = ['Toggle sonification mode', 'S', 'sound audio tones'];
    expect(fuzzyMatches('sound', row)).toBe(true);
    expect(fuzzyMatches('s', row)).toBe(true);
    expect(fuzzyMatches('speech', row)).toBe(false);
  });

  it('matches everyday words only as whole words', () => {
    expect(keywordMatches('highlight', 'highlight')).toBe(true);
    expect(keywordMatches('highlighted', 'highlight')).toBe(true);
    expect(keywordMatches('higlight', 'highlight')).toBe(true);
    expect(keywordMatches('high', 'highlight')).toBe(false);
    const label = 'Select a datapoint';
    expect(fuzzyMatches('high', label, 'choose pick mark highlight')).toBe(false);
    expect(fuzzyMatches('highlight', label, 'choose pick mark highlight')).toBe(true);
    // Labels still match on a start of a word
    expect(fuzzyMatches('sel', label, 'choose pick mark highlight')).toBe(true);
  });

  it('finds keys, including punctuation', () => {
    expect(fuzzyMatches('[', ['Go to the series minimum', '['])).toBe(true);
    expect(fuzzyMatches('shift home', ['Play datapoints to the left', 'Shift+Home'])).toBe(true);
  });
});
