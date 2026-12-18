// WORD HIGHLIGHT TEXT: the color of the word the Tour Guide is speaking, in
// the caption (caption.ts, ::highlight(para-tour-word)), so it reads on its
// background whatever that is. The background is the word highlight color
// (controlPanel.caption.wordHighlightColor), or, while that's empty, the
// theme color in effect. The text is black or white, whichever has more
// contrast with that background.
//
// It used to be white whatever the background, so on a light theme color the
// word vanished (ChatGPT's review of #1521). The theme contrast color isn't
// used: it's set on its own, so with a light theme color it can be light too
// (Doug's check, 2026-12-17). Pure, so it's unit-tested.

import { cssColorToHex, wcagContrastRatio } from '../common/contrast';

/**
 * The CSS color for the spoken word's text: black or white, whichever has
 * more contrast with its background, the word highlight color if one is set,
 * else `themeColor` (the theme color in effect). A background that can't be
 * read: white, as before.
 */
export function wordHighlightTextColor(highlightColor: string, themeColor: string): string {
  const background = cssColorToHex(highlightColor.trim() || themeColor);
  if (!background) return 'white';
  return wcagContrastRatio('#000000', background) > wcagContrastRatio('#ffffff', background)
    ? 'black' : 'white';
}
