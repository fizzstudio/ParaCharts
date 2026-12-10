// DOWNLOADED VOICES: ParaCharts' own minimal declarations for
// the vendored paradee-g2p.js (see SOURCE.md), so TypeScript doesn't check the JS.

export const LANG_OF: Record<string, string>;

/** Paradee's neural grapheme-to-phoneme model */
export class ParadeeG2P {
  /** `ort` is the onnxruntime-web module; `model` the g2p.onnx bytes; `data` g2p.json */
  static create(ort: unknown, model: Uint8Array, data: unknown): Promise<ParadeeG2P>;
  phonemize(text: string, lang?: string): Promise<string> | string;
}
