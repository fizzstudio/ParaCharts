// DOWNLOAD PROGRESS: how much of the downloaded voices' files has arrived,
// for the Voice Options dialog's progress bar. The first download is about
// 34 MB, and without this the dialog said only "Downloading voices…" until
// it was done.
//
// The worker counts the bytes as they arrive (countingFetch()), every file
// its load fetches, the runtime's included, and reports them against
// DOWNLOAD_BYTES, the files' expected total. Not the responses'
// Content-Length: a compressed response reports its compressed size while
// the stream delivers the uncompressed bytes, and a cross-origin response
// doesn't say whether it's compressed, so the sizes can't be trusted. The
// model and pronunciation files follow upstream's main branch, so their
// sizes may drift a little: the bar is held below full until the voices
// are actually ready (downloadFraction()).
//
// Pure apart from fetch, which tests replace.

/**
 * The bytes the worker's load fetches (paradee_worker.ts), as served by
 * fetch-models.sh (2026-12): onnxruntime-web 1.31.1's three files (exact,
 * pinned by runtime_integrity.ts), Paradee v1.3's config and model, and the
 * American English pronunciation data loaded with it (Paradee's G2P model
 * and data, misaki's US dictionaries, the English tags). British English
 * and the other languages' data load later, on first use, and aren't
 * counted.
 */
export const DOWNLOAD_FILES: Readonly<Record<string, number>> = {
  'ort.wasm.min.mjs': 53_725,
  'ort-wasm-simd-threaded.mjs': 24_738,
  'ort-wasm-simd-threaded.wasm': 14_848_852,
  'config.json': 2_103,
  'paradee_int8.onnx': 8_462_503,
  'g2p/g2p.onnx': 919_774,
  'g2p/g2p.json': 2_777_148,
  'g2p/en-tags.json': 324_417,
  'misaki/us_gold.json': 3_000_469,
  'misaki/us_silver.json': 3_099_517,
};

/** Their total, about 33.5 MB */
export const DOWNLOAD_BYTES = Object.values(DOWNLOAD_FILES).reduce((sum, n) => sum + n, 0);

/** Bytes arrived so far, of the expected total */
export interface DownloadProgress { loaded: number; total: number }

/** How often the worker reports progress, at most, in ms */
export const PROGRESS_INTERVAL_MS = 100;

/**
 * The share done, for a progress bar: at most 0.99, since the expected
 * total is an estimate for the model files, and the voices aren't ready
 * until they've also started up
 */
export function downloadFraction({ loaded, total }: DownloadProgress): number {
  return total > 0 ? Math.min(loaded / total, 0.99) : 0;
}

/** Megabytes, to one decimal place below 10 and whole above ("3.4", "12") */
export function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  return mb < 10 ? mb.toFixed(1) : String(Math.round(mb));
}

/**
 * A fetch whose response bodies report each chunk's size to `onBytes` as
 * they're read. The response is otherwise the same (status, headers), so
 * callers read it as usual.
 */
export function countingFetch(onBytes: (n: number) => void,
  fetchFn: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const response = await fetchFn(input, init);
    if (!response.body) return response;
    const counted = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        onBytes(chunk.byteLength);
        controller.enqueue(chunk);
      },
    }));
    return new Response(counted, {
      status: response.status, statusText: response.statusText, headers: response.headers,
    });
  };
}
