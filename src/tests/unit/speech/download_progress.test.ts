// DOWNLOAD PROGRESS: counting the downloaded voices' bytes as they arrive,
// the expected total, and what the progress bar shows; and when the chart
// announces that the voices are ready
import { describe, it, expect } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import {
  countingFetch, downloadFraction, megabytes, DOWNLOAD_BYTES, DOWNLOAD_FILES,
} from '../../../../lib/speech/hosted/download_progress';
import { hostedStatusNews } from '../../../../lib/speech/hosted_voice';

describe('download progress', () => {
  it('counts each chunk of a response as it is read, and keeps the response as it was', async () => {
    const chunks = [new Uint8Array(3), new Uint8Array(5)];
    const body = new ReadableStream<Uint8Array>({
      start(controller) { chunks.forEach(c => controller.enqueue(c)); controller.close(); },
    });
    const fake = (async () => new Response(body, { status: 200, headers: { 'x-test': 'kept' } })) as typeof fetch;
    const counts: number[] = [];
    const response = await countingFetch(n => counts.push(n), fake)('file');
    expect(response.ok).toBe(true);
    expect(response.headers.get('x-test')).toBe('kept');
    expect((await response.arrayBuffer()).byteLength).toBe(8);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it('keeps a failed response\'s status, so it still fails', async () => {
    const fake = (async () => new Response('missing', { status: 404 })) as typeof fetch;
    const response = await countingFetch(() => {}, fake)('file');
    expect(response.ok).toBe(false);
    expect(response.status).toBe(404);
  });

  it('expects about 33.5 MB', () => {
    expect(DOWNLOAD_BYTES).toBe(33_513_246);
  });

  // voices/ holds the real files once `npm run fetch-models` has run;
  // skipped where it hasn't (voices/ is gitignored). If upstream's files
  // change size, this says which, to update DOWNLOAD_FILES.
  it.skipIf(!existsSync('voices/paradee-v1.3/config.json'))(
    'matches the sizes of the files fetch-models downloads', () => {
      for (const [file, size] of Object.entries(DOWNLOAD_FILES)) {
        const path = file.startsWith('ort') ? `voices/ort/${file}` : `voices/paradee-v1.3/${file}`;
        expect(statSync(path).size, file).toBe(size);
      }
    });

  it('holds the bar below full until the voices are ready', () => {
    expect(downloadFraction({ loaded: 0, total: 100 })).toBe(0);
    expect(downloadFraction({ loaded: 50, total: 100 })).toBe(0.5);
    // More than expected (a model file grew): still not full
    expect(downloadFraction({ loaded: 120, total: 100 })).toBe(0.99);
    expect(downloadFraction({ loaded: 5, total: 0 })).toBe(0);
  });

  it('shows megabytes to a tenth below 10, whole above', () => {
    expect(megabytes(3_400_000)).toBe('3.4');
    expect(megabytes(33_513_246)).toBe('34');
  });
});

describe('ready announcement', () => {
  it('tells the reader when voices they switched on are ready, or failed', () => {
    expect(hostedStatusNews('loading', 'ready', true)).toBe('ready');
    expect(hostedStatusNews('loading', 'failed', true)).toBe('failed');
  });

  it('says nothing for a load a saved preference started as the page loaded', () => {
    expect(hostedStatusNews('loading', 'ready', false)).toBeNull();
  });

  it('says nothing for other changes', () => {
    expect(hostedStatusNews('off', 'loading', true)).toBeNull();
    expect(hostedStatusNews('loading', 'off', true)).toBeNull();
    expect(hostedStatusNews('ready', 'ready', true)).toBeNull();
  });
});
