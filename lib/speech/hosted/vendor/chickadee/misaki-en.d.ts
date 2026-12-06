// DOWNLOADED VOICES: ParaCharts' own minimal declarations for
// the vendored misaki-en.js (see SOURCE.md), so TypeScript doesn't check the JS.

import type { ParadeeG2P } from './paradee-g2p';

/** A fallback for words the lexicon doesn't know */
export type EnglishFallback = unknown;

/** Chickadee's port of the misaki English lexicon G2P */
export class MisakiEnglish {
  constructor(british: boolean, data: { gold: unknown; silver: unknown }, tags: unknown, fallback?: EnglishFallback | null);
  phonemize(text: string): Promise<string> | string;
}

export function englishFallback(g2p: ParadeeG2P, british: boolean, plain: MisakiEnglish): EnglishFallback;
