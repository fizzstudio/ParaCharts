# Downloaded Voices

::: warning Experimental
Downloaded voices are an experiment. The API, the file layout and the voices themselves may change.
:::

By default, ParaCharts speaks through the browser's Web Speech API, so what users hear depends on their browser and operating system. A page can also offer **downloaded voices**: a small neural text-to-speech model ([Paradee v1.3](https://huggingface.co/sahilmahendrakar/Paradee-8M-v1.3)) that runs entirely in the browser. No chart text leaves the device.

When a page offers them, the **Voice Options** dialog (the **Voices** button on the Audio tab) shows a **Use downloaded voices** checkbox. Nothing is downloaded until a user ticks it. Then the voice list shows Paradee's eight voices instead of the system ones, with Heart as the American English default. The choice is saved on the user's device, so the voices load automatically on later visits.

Your site serves the voice files itself. This page covers which files to serve, how to point ParaCharts at them, and what your server needs.

## 1. Get the files

Two sets of files are needed:

- **The voice model and pronunciation data:** Paradee v1.3, plus the pronunciation (G2P) data from [Chickadee](https://github.com/sahilmahendrakar/chickadee).
- **The runtime:** three files from [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) 1.31.1, which runs the model.

From a checkout of the ParaCharts repository, one command downloads both, into `voices/paradee-v1.3/` and `voices/ort/`, the layout shown in the next step:

```sh
npm run fetch-models
```

Without a checkout, you can get the runtime files from npm instead:

```sh
npm pack onnxruntime-web@1.31.1
tar -xzf onnxruntime-web-1.31.1.tgz package/dist/ort.wasm.min.mjs \
  package/dist/ort-wasm-simd-threaded.mjs package/dist/ort-wasm-simd-threaded.wasm
```

ParaCharts' own Storybook uses the same files: after `npm run fetch-models`, it offers the voices from `voices/paradee-v1.3/` and `voices/ort/`.

The fetch script downloads the model and pronunciation data from the upstream repositories' `main` branches, not pinned revisions, and lists each file's expected size. If a size differs, upstream has changed. The runtime is pinned to 1.31.1.

Use onnxruntime-web **1.31.1**, the version ParaCharts was tested with. It has to be exactly that version's files, unchanged: before running the runtime, ParaCharts checks each of the three files against its SHA-384 hash and refuses any that doesn't match. So a wrong `runtimeUrl`, a compromised server, or a changed file can't make your page run someone else's code; the voices just don't load. Compression on the way (gzip, Brotli) is fine, since the check is on the decompressed file, but a server or CDN that rewrites JavaScript (minifying it again, injecting code) will make the check fail.

## 2. Put them on your server

Copy them to two folders on your site, for example:

```
voices/
  paradee-v1.3/
    paradee_int8.onnx        8.5 MB   the voice model
    config.json                       the model's phoneme vocabulary
    LICENSE                           Apache-2.0: keep it with the files
    g2p/
      g2p.onnx               0.9 MB   pronunciation model
      g2p.json               2.8 MB
      en-tags.json           0.3 MB
    misaki/
      us_gold.json           3.0 MB   American English dictionary
      us_silver.json         3.1 MB
      gb_gold.json           2.8 MB   British English dictionary
      gb_silver.json         3.7 MB
      README.md                         source and license of the dictionaries: keep it
  ort/
    ort.wasm.min.mjs        54 kB   onnxruntime-web 1.31.1
    ort-wasm-simd-threaded.mjs  25 kB
    ort-wasm-simd-threaded.wasm 14.8 MB
```

The fetch script also saves `MODEL_CARD.md` and `tokenizer.json`. ParaCharts doesn't load them, or the README files, but they're small and document where the files came from.

**What a user downloads:** with an American English voice, about 34 MB the first time they tick the box: the model, the pronunciation data, the American dictionary and the runtime. The British dictionary (6.5 MB) is loaded only if they choose a British voice. After that, the browser's HTTP cache serves the files, so set long cache lifetimes (see [Server requirements](#_4-server-requirements)).

## 3. Offer the voices

Tell ParaCharts where the two folders are, once, from the page itself: its script, or attributes on a chart. Either way, the voices are offered to every chart on the page.

**Where the voices come from is the site's choice, not a chart setting.** A chart's manifest, a style file, CSS, and a reader's preferences can't name these folders: they have no setting for them. The runtime's folder is where ParaCharts loads code from, and both folders are servers every reader's browser contacts, so they must be the site's choice, never its data's. A manifest is often written elsewhere, by a CMS or a third party.

### From the page's script

```ts
import { offerDownloadedVoices } from 'paracharts';

offerDownloadedVoices({
  modelsUrl: '/voices/paradee-v1.3/',
  runtimeUrl: '/voices/ort/',
});
```

No chart is needed: call it once, when the page loads (the offer isn't saved anywhere, so make it on every page load). It can also set [tuning](#tuning). `chart.api.ui.voices.offerDownloaded()` does the same, from a chart you already have.

### Without script

```html
<para-chart manifest="chart.json"
  voices-models-url="/voices/paradee-v1.3/"
  voices-runtime-url="/voices/ort/"></para-chart>
```

One chart with both attributes offers the voices to the whole page.

**If people you don't trust can write your pages' chart markup** (some CMSs let authors add `<para-chart>` elements with any attributes), offer the voices from script only, and don't let those attributes through. Whoever can set them chooses which servers readers' browsers contact. Code can't run from there, though: only the genuine voice runtime is ever run (see [Server requirements](#_4-server-requirements)).

`chart.api.ui.voices` can also tell you:
- `downloadedStatus`: `'off'` (not offered, or the user hasn't switched them on), `'loading'`, `'ready'` or `'failed'`;
- `list()`: the voices users can choose right now, each with `voiceURI`, `name`, `lang` and `isDownloaded`.

### How offers behave

- **Both URLs are needed.**
- **Nothing downloads until a user switches the voices on.** The voice code (about 100 kB) and the files above load only then.
- **The offer covers the whole page.** One offer is enough to show the checkbox on every chart.
- **Offers of the same folders share one loaded model,** so moving between charts doesn't reload it.
- **If offers name different folders,** the last one wins.
- **Removing the attributes, or loading another manifest, doesn't withdraw an offer.**
- **Relative URLs resolve against the page.**

### Tuning

By default, every voice speaks at its own pitch and at the user's **Speech rate** and **Speech pitch** settings. To adjust particular voices, pass `tuning` to `offerDownloadedVoices()` (or `offerDownloaded()`), keyed by Paradee voice id:
- Values multiply the user's own pitch and rate settings.
- Tuning applies to the whole page.
- Settings that later name the same folders keep the tuning.

```ts
chart.api.ui.voices.offerDownloaded({
  modelsUrl: '/voices/paradee-v1.3/',
  runtimeUrl: '/voices/ort/',
  tuning: {
    af_heart: { rate: 1.1 },
    am_puck: { pitch: 0.95 },
  },
});
```

| Voice id | Name | Language |
|---|---|---|
| `af_heart` | Heart | American English (default) |
| `am_puck` | Puck | American English |
| `bf_isabella` | Isabella | British English |
| `bm_fable` | Fable | British English |
| `ff_siwis` | Siwis | French |
| `em_alex` | Alex | Spanish |
| `hf_alpha` | Alpha | Hindi |
| `hm_omega` | Omega | Hindi |

## 4. Server requirements

**HTTPS.** The voices need a page served over HTTPS (or `localhost`, while developing). On a plain-HTTP page they aren't offered, unless the site opts in: see [Sites still on plain HTTP](#sites-still-on-plain-http) below.

**MIME types.**
- Serve `.mjs` as `text/javascript`.
- Serve `.wasm` as `application/wasm`. Browsers need this to compile WebAssembly efficiently.
- `.onnx` can be `application/octet-stream`.

**Compression.** Enable gzip or Brotli for `.wasm`, `.json` and `.mjs` files.

**Caching.** The folder names carry the versions (`paradee-v1.3`, onnxruntime 1.31.1), so you can cache the files for a long time. If you update either, use a new folder name.

**ParaCharts' own files.** The voices run in a Web Worker, which ParaCharts' build puts in `dist/assets/paradee_worker-*.js`, next to the code that loads it:
- If you serve ParaCharts' `dist/` folder as is, include `assets/`.
- If you bundle ParaCharts with your own build tool, make sure that file is copied to your output, beside the chunk that loads it.
- Browsers only run workers from the page's own origin, so ParaCharts must be served from your site, not from another domain such as a CDN.

**Development servers that transform JavaScript.** Some development servers change `.mjs` files as they serve them. Vite's dev server does: it rewrites their imports and adds a source map. The runtime's files then fail the check, and the voices don't load. With Vite, put the voice folders in your `public/` folder, which Vite serves unchanged, or serve them from a plain static server. ParaCharts' own Storybook serves `voices/` unchanged for this reason (`serveVoicesAsIs()` in `vite.config.ts`).

**Other origins.** `modelsUrl` and `runtimeUrl` may point to another origin, as long as it sends CORS headers (`Access-Control-Allow-Origin`). Serving them from your own site is simpler, and means no third party sees your users' requests.

**Content Security Policy.** If your site has one, it must allow:

| Directive | Must allow | Why |
|---|---|---|
| `worker-src` | the origin serving ParaCharts (usually `'self'`) | the voice worker |
| `script-src` | `blob:`, and `'wasm-unsafe-eval'` | the runtime's checked files run from `blob:` URLs, and it compiles WebAssembly |
| `connect-src` | the `modelsUrl` and `runtimeUrl` origins | the model, data and runtime files are fetched (the runtime's to be checked before they run) |

**Cross-origin isolation is not needed.** The voices run on a single thread, which is how they were measured. Isolation headers would let the runtime use more threads, but that hasn't been tested.

### Sites still on plain HTTP

Some sites can't use HTTPS yet. School and company intranets are the usual case, and they're often where readers need these voices most. ParaCharts lets those sites use the downloaded voices, with as much protection as plain HTTP allows. This section says what that means.

**What ParaCharts always does, on HTTPS or HTTP:** before any of the voice runtime runs, ParaCharts checks every one of its files against the exact files it was tested with (onnxruntime-web 1.31.1). If anything differs, whether a wrong folder, a server that was broken into, or a file that was changed on its way, nothing runs, and readers keep their system voices. Only the genuine runtime ever runs. This check is never skipped.

**Why HTTPS is the default:** the check uses the browser's built-in cryptography, and browsers provide it only on secure (HTTPS) pages. So on a plain-HTTP page, by default, ParaCharts doesn't offer the voices at all: readers never see an option that can't work, nothing is downloaded, and the browser console tells the site's developer why.

**Opting in.** A site that must stay on HTTP can turn the voices on anyway:

```ts
offerDownloadedVoices({
  modelsUrl: '/voices/paradee-v1.3/',
  runtimeUrl: '/voices/ort/',
  allowInsecureHttp: true,
});
```

Or, without script, the `voices-allow-insecure-http` attribute beside the two folder attributes. Then the voices are offered, and the same check runs with ParaCharts' own implementation of the same standard algorithm (SHA-384), tested against the standard's published test values and against the browsers' own. It takes about half a second, once, when a reader first switches the voices on. The browser console notes that the voices are running over insecure HTTP, so it shows up in a review of the site.

**What the opt-in can't protect against.** These are true of everything on a plain-HTTP site, not only the voices, and no web page can fix them on its own:
- **Others on the same network can see what's loaded:** which pages and charts are opened, and the voice files being downloaded.
- **Others on the same network can change what's loaded,** including ParaCharts itself and the list of files it expects. Someone able to do that controls the whole page, voices or not.

**In short:** with the opt-in, ParaCharts gives the voices the same protection it gives them on HTTPS, as far as ParaCharts itself can provide it. What's left is the protection only HTTPS gives, and moving the site to HTTPS is still the real fix. The option's name, `allowInsecureHttp`, says so on purpose: the connection is insecure, and the site accepts that.

## 5. Check that it works

1. Open a chart, then **Voices** on the Audio tab. The **Use downloaded voices** checkbox should be there. If it isn't, the page hasn't offered the voices, named only one of the two folders, or is on plain HTTP without the opt-in (the console says so).
2. Tick it. The status line says "Downloading voices…", with a progress bar and how much has arrived (about 34 MB the first time), and system voices are used meanwhile. On a fast connection the voices are ready in a few seconds: the chart announces "The downloaded voices are ready." (through its live region, so screen readers hear it too, even with the dialog closed), and Heart appears in the Voice menu. A load started by the saved checkbox when a page opens isn't announced.
3. Press **Preview voice**.

If loading fails, the status line says so (and the chart announces it, if the reader just ticked the box), and charts keep using system voices. The browser console shows a warning, "Downloaded voices failed to load; using system voices.", with the reason, usually the URL that failed:

| Console shows | Likely cause |
|---|---|
| `404 …/paradee_int8.onnx` (or another file under `modelsUrl`) | `modelsUrl` is wrong, or a file is missing |
| `…/ort.wasm.min.mjs isn't onnxruntime-web 1.31.1's file` (or another runtime file) | the file isn't 1.31.1's exactly: another version, a changed file, or a server that rewrites JavaScript |
| `404 …/ort.wasm.min.mjs` (or another runtime file) | `runtimeUrl` is wrong, or a file is missing |
| A failed request for `paradee_worker-*.js` | `dist/assets/` isn't being served (see [ParaCharts' own files](#_4-server-requirements)) |
| A Content Security Policy violation | see the table above |
| `this browser lacks Worker, WebAssembly or AudioContext` | an unsupported browser; system voices are used |
| `the downloaded voices weren't offered, because this page isn't served over HTTPS` (and no checkbox) | the page is on plain HTTP; see [Sites still on plain HTTP](#sites-still-on-plain-http) |

To start over, untick the box. To clear the saved choice, remove the `paracharts:voicePreferences:v1` key from the site's local storage.

## Limits

- **Languages:** English (American and British), French, Spanish and Hindi. There are no German or Chinese voices. With downloaded voices on, a chart in another language would be read with an English voice, so offer them only on pages whose charts are in those languages.
- **Browsers:** tested in Chrome on macOS only.
- **Low-end devices:** speed on low-end hardware hasn't been measured. On a recent Mac, one second of speech takes about 0.13 seconds to make (up to 0.25 seconds for the first sentence after a pause). Speech starts about half a second after it's requested: a long first sentence is made in shorter pieces, and the rest is made while the first part plays.

## Licenses

| Files | License |
|---|---|
| Paradee v1.3 model | Apache-2.0, © Sahil Mahendrakar. Keep its `LICENSE` with the files. |
| Pronunciation model (`g2p/`), and the Chickadee code inside ParaCharts | Apache-2.0, © Sahil Mahendrakar |
| English dictionaries (`misaki/`), from [misaki](https://github.com/hexgrad/misaki) 0.9.4 | Apache-2.0, © hexgrad. Keep `misaki/README.md`, which says so. |
| onnxruntime-web | MIT, © Microsoft |
