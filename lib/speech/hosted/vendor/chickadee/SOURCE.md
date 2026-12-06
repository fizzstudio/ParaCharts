# Vendored: Chickadee

These files are copied **unchanged** from Chickadee by Sahil Mahendrakar, licensed under Apache-2.0 (see [LICENSE](LICENSE)):

- Repository: https://github.com/sahilmahendrakar/chickadee
- Path: `extension/src/`
- Branch: `main`, downloaded 2026-11-27. The upstream commit wasn't recorded.

| File | Used for |
|---|---|
| `wordtimes.js` | Turning Paradee's duration output into per-word times (`DURATIONS`, `withOutput`, `wordTimes`, `textWords`, `phonemeWords`) |
| `paradee-g2p.js` | Paradee's neural grapheme-to-phoneme model (`ParadeeG2P`) |
| `misaki-en.js` | Chickadee's port of the misaki English lexicon G2P (`MisakiEnglish`, `englishFallback`) |

The `.d.ts` files beside them are ParaCharts' own: minimal type declarations, so TypeScript uses them instead of type-checking the JavaScript.

They're imported by `lib/speech/hosted/paradee_worker.ts`. If you change the `.js` files, record the change here, as Apache-2.0 §4(b) requires.
