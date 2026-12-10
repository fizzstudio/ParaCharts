// DOWNLOADED VOICES: ParaCharts' own minimal declarations for
// the vendored wordtimes.js (see SOURCE.md), so TypeScript doesn't check the JS.

/** The graph node holding Paradee's per-token durations */
export const DURATIONS: string;
/** The ONNX model bytes with `name` added as a graph output */
export function withOutput(model: Uint8Array, name: string): Uint8Array;
/** Seconds [start, end) for each text word */
export function wordTimes(phonemes: string, durations: number[], counts: number[], lens: number[]): [number, number][];
/** The words of a text, as character ranges [from, to) */
export function textWords(text: string): { from: number; to: number }[];
/** The words of a phoneme string, with their lengths */
export function phonemeWords(phonemes: string): { len: number }[];
