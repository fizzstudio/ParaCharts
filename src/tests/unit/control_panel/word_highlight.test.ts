// WORD HIGHLIGHT TEXT (lib/control_panel/word_highlight.ts): the Tour
// Guide's spoken word stays readable on its background, the word highlight
// color or the theme color. It was white on anything, so it vanished on a
// light theme color (ChatGPT's review of #1521); the theme contrast color
// isn't used, since it can be light too (Doug's check, 2026-12-17).
import { describe, it, expect } from 'vitest';
import { wordHighlightTextColor } from '../../../../lib/control_panel/word_highlight';

describe('wordHighlightTextColor', () => {
  it('reads on the theme color when no highlight color is set', () => {
    // A very light theme color, as in Doug's check: black, not white
    expect(wordHighlightTextColor('', '#f4f8ff')).toBe('black');
    expect(wordHighlightTextColor('  ', '#ffffff')).toBe('black');
    // The licensed and free editions' theme colors: white
    expect(wordHighlightTextColor('', '#295ca3')).toBe('white');
    expect(wordHighlightTextColor('', '#6f358d')).toBe('white');
  });

  it('reads on a highlight color, whatever the theme color', () => {
    expect(wordHighlightTextColor('#ffff00', '#295ca3')).toBe('black');
    expect(wordHighlightTextColor('hsl(210, 100%, 88%)', '#295ca3')).toBe('black');
    expect(wordHighlightTextColor('#000080', '#ffffff')).toBe('white');
  });

  it('keeps white for a background it can\'t read', () => {
    expect(wordHighlightTextColor('not a color', '#ffffff')).toBe('white');
  });
});
