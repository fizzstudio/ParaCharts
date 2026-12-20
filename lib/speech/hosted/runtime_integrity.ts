// RUNTIME INTEGRITY: the downloaded voices run onnxruntime-web, fetched from
// the folder the site names when it offers the voices. Before any of
// it runs, each of its three files is checked against the SHA-384 hash of the
// version ParaCharts was tested with, and a file that doesn't match is
// refused. So only the genuine runtime can run, whatever server the folder is
// on: a wrong address, a compromised server or CDN, or a tampered file stops
// the voices from loading (status 'failed'; system voices carry on) instead
// of running someone else's code in the page's name (#1518, item 1).
//
// import() has no integrity option (as <script integrity> has), so the
// checked bytes are what run: the two scripts from blob URLs made from them,
// and the .wasm handed to onnxruntime-web directly (env.wasm.wasmBinary), so
// it fetches nothing itself. A site with a strict Content-Security-Policy
// must allow blob: scripts for the worker.
//
// INSECURE HTTP: browsers provide crypto.subtle only on secure pages (HTTPS,
// or localhost). On a plain-HTTP page the files can't be checked with it, so
// the runtime is refused before anything is fetched (the page doesn't even
// offer the voices: offer.ts), unless the site opted in with
// allowInsecureHttp. Then the same check runs with our own SHA-384
// (sha384.ts): the check is never skipped.
//
// Upgrading onnxruntime-web means new hashes: run
// `sh scripts/runtime-hashes.sh` on the new version's files (after
// fetch-models.sh downloads them) and paste its output here. Model and
// pronunciation files are data, not code, and aren't checked (they also
// follow upstream's main branch, so their hashes would change).
//
// Runs in the worker (paradee_worker.ts); pure apart from fetch, which tests
// replace.

import { sha384Bytes } from './sha384';

/** The onnxruntime-web version the hashes are for */
export const ORT_VERSION = '1.31.1';

/** onnxruntime-web's files, by role: their names in the folder and their SHA-384 (base64) */
export const ORT_FILES = {
  /** The WASM-only entry point */
  main: { file: 'ort.wasm.min.mjs', sha384: 'Vo83xJ0b4xRW+799QzqOViZ2AdoasAnbfsI9UCyxkEGv/8dtIqcHTZ4EJOlDMcfc' },
  /** The Emscripten glue the entry point imports */
  glue: { file: 'ort-wasm-simd-threaded.mjs', sha384: 'L9olMNCg9w3FaNhr+m7EAeeiUpM5zy2Nlh6APnoogtFXjsL4ZZZRXlYhSVJc1r3j' },
  /** The WebAssembly binary */
  wasm: { file: 'ort-wasm-simd-threaded.wasm', sha384: 'bQJgW/bZhNOlc9KU45Zu0dyd0EFfNpkOZjfHyH/90dkZQSBBGkFTsAJaabSyYA4Z' },
} as const;

/** Whether the browser's own cryptography is here (only on secure pages) */
export const hasSubtleCrypto = () => !!globalThis.crypto?.subtle;

/**
 * Whether the runtime can be checked here: with the browser's cryptography,
 * or, on a plain-HTTP page whose site opted in (allowInsecureHttp), our own
 */
export const canVerify = (allowInsecureHttp: boolean) => hasSubtleCrypto() || allowInsecureHttp;

/**
 * The SHA-384 of some bytes, base64 (as in a Subresource Integrity value,
 * without the prefix): with the browser's cryptography where it's here,
 * else our own (sha384.ts)
 */
export async function sha384(bytes: ArrayBuffer): Promise<string> {
  const digest = hasSubtleCrypto()
    ? new Uint8Array(await crypto.subtle.digest('SHA-384', bytes))
    : sha384Bytes(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...digest));
}

/**
 * Fetch a file and return its bytes if their SHA-384 is `expected`; else
 * throw, naming the file. Also throws if the fetch fails.
 */
export async function verifiedBytes(url: string, expected: string,
  fetchFn: typeof fetch = fetch): Promise<ArrayBuffer> {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const bytes = await response.arrayBuffer();
  if (await sha384(bytes) !== expected) {
    throw new Error(`${url} isn't onnxruntime-web ${ORT_VERSION}'s file (its SHA-384 doesn't match), so it wasn't run`);
  }
  return bytes;
}

/** onnxruntime-web, checked: blob URLs for its two scripts, and its .wasm's bytes */
export interface VerifiedRuntime {
  mainUrl: string;
  glueUrl: string;
  wasm: ArrayBuffer;
}

/**
 * Fetch onnxruntime-web's three files from `folderUrl` (ending in '/') and
 * check each against ORT_FILES. All three or none: one wrong file refuses
 * the runtime. The blob URLs are kept for the worker's life (the scripts are
 * small, and the runtime may import its glue again). Refused before
 * anything is fetched where the files couldn't be checked: a plain-HTTP
 * page whose site hasn't opted in (`allowInsecureHttp`).
 */
export async function loadVerifiedRuntime(folderUrl: string,
  fetchFn: typeof fetch = fetch, allowInsecureHttp = false): Promise<VerifiedRuntime> {
  if (!canVerify(allowInsecureHttp)) {
    throw new Error('The downloaded voices need a secure (HTTPS) page, or the site\'s allowInsecureHttp opt-in, '
      + 'so the voice runtime can be checked before it runs; nothing was downloaded');
  }
  const [main, glue, wasm] = await Promise.all([ORT_FILES.main, ORT_FILES.glue, ORT_FILES.wasm]
    .map(({ file, sha384: hash }) => verifiedBytes(folderUrl + file, hash, fetchFn)));
  const script = (bytes: ArrayBuffer) => URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
  return { mainUrl: script(main), glueUrl: script(glue), wasm };
}
