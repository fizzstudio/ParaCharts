// RUNTIME INTEGRITY, in a real browser and a real worker: the voice worker
// runs onnxruntime-web only if its files match 1.31.1's hashes
// (runtime_integrity.ts). A decoy runtime (src/tests/fixtures/decoy-ort/)
// must be refused without running; the genuine runtime, where
// `npm run fetch-models` has put it in voices/, must load.
import { describe, it, expect } from 'vitest';

// From the server's root: Vite rewrites new URL(…, import.meta.url) and drops a folder's slash
const DECOY = new URL('/src/tests/fixtures/decoy-ort/', location.href).href;
const VOICES = new URL('/voices/', location.href).href;
const hasVoices = await fetch(VOICES + 'ort/ort.wasm.min.mjs', { method: 'HEAD' })
  .then(r => r.ok, () => false);

interface Progress { loaded: number; total: number }
interface Reply { id: number; error?: string; modelMs?: number; progress: Progress[] }

/**
 * Start the real voice worker, send it a load request, and wait for its
 * reply. The download progress messages that come before it (DOWNLOAD
 * PROGRESS, download_progress.ts) aren't the reply: they're collected in
 * its `progress`.
 */
async function load(ortUrl: string, modelsUrl: string): Promise<Reply> {
  const worker = new Worker(new URL('../../../lib/speech/hosted/paradee_worker.ts', import.meta.url),
    { type: 'module' });
  const progress: Progress[] = [];
  try {
    return await new Promise<Reply>((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.progress === true) progress.push({ loaded: data.loaded, total: data.total });
        else resolve({ ...data, progress });
      };
      worker.onerror = e => reject(new Error(e.message || 'worker error'));
      worker.postMessage({ type: 'load', id: 1, ortUrl, modelsUrl });
    });
  } finally {
    worker.terminate();
  }
}

/** Every announcement the decoy makes while `during` runs, plus a moment after */
async function decoyRuns(during: () => Promise<unknown>): Promise<unknown[]> {
  const heard: unknown[] = [];
  const channel = new BroadcastChannel('paracharts-decoy-runtime');
  channel.onmessage = ({ data }) => heard.push(data);
  try {
    await during();
    await new Promise(r => setTimeout(r, 300));
  } finally {
    channel.close();
  }
  return heard;
}

describe('the voice runtime integrity check, in a worker', () => {
  it('can hear the decoy when it runs (the control: the detector works)', async () => {
    const heard = await decoyRuns(() => import(/* @vite-ignore */ DECOY + 'ort.wasm.min.mjs'));
    expect(heard).toContainEqual({ ran: 'ort.wasm.min.mjs' });
  });

  it('refuses a decoy runtime, without running it', async () => {
    let reply: Reply | undefined;
    const heard = await decoyRuns(async () => { reply = await load(DECOY, VOICES + 'paradee-v1.3/'); });
    expect(reply?.error).toMatch(/isn't onnxruntime-web 1\.31\.1's file/);
    expect(heard).toEqual([]);
  });

  it.skipIf(!hasVoices)('loads the genuine runtime and the model (voices/ from fetch-models)', async () => {
    const reply = await load(VOICES + 'ort/', VOICES + 'paradee-v1.3/');
    expect(reply.error).toBeUndefined();
    expect(reply.modelMs).toBeGreaterThan(0);
  }, 60_000);

  it.skipIf(!hasVoices)('reports download progress while it loads, and none after', async () => {
    const reply = await load(VOICES + 'ort/', VOICES + 'paradee-v1.3/');
    expect(reply.error).toBeUndefined();
    // From a local server the whole load can take under 100 ms, the
    // reporting interval, so there may be only one report; at least one
    // comes once the first chunk arrives
    expect(reply.progress.length).toBeGreaterThan(0);
    const loaded = reply.progress.map(p => p.loaded);
    expect(loaded).toEqual([...loaded].sort((a, b) => a - b));
    expect(reply.progress.every(p => p.total === reply.progress[0].total && p.total > 30_000_000)).toBe(true);
  }, 60_000);
});
