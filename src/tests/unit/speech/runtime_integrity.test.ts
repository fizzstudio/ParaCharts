// RUNTIME INTEGRITY (runtime_integrity.ts): onnxruntime-web's files run only
// if each matches the tested version's SHA-384; anything else is refused
// before it runs. The real files aren't in the repository (voices/ is
// gitignored), so the checks are tested with stand-in bytes and their own
// hashes; the pinned hashes are checked against the real files where
// fetch-models.sh has downloaded them.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { sha384, verifiedBytes, loadVerifiedRuntime, canVerify, ORT_FILES } from '../../../../lib/speech/hosted/runtime_integrity';

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const serve = (files: Record<string, ArrayBuffer>) => vi.fn(async (url: string) =>
  url in files ? new Response(files[url]) : new Response(null, { status: 404 })) as unknown as typeof fetch;

describe('the runtime integrity check', () => {
  it('hashes as Subresource Integrity does (SHA-384, base64)', async () => {
    // The SHA-384 of "abc" (FIPS 180-2's test vector), in base64
    expect(await sha384(bytes('abc')))
      .toBe('ywB1P0WjXou1oD1pmsZQBycsMqsO3tFjGotgWkP/W+2AhgcroefMI1i67KE0yCWn');
  });

  it('pins a well-formed SHA-384 for each of the three files', () => {
    for (const { sha384: hash } of Object.values(ORT_FILES)) {
      expect(hash).toMatch(/^[A-Za-z0-9+/]{64}$/);
    }
  });

  // voices/ort/ holds the real files once `npm run fetch-models` has run;
  // skipped where it hasn't (voices/ is gitignored)
  it.skipIf(!existsSync('voices/ort/ort.wasm.min.mjs'))(
    'pins the hashes of the runtime files fetch-models.sh downloads', async () => {
      for (const { file, sha384: hash } of Object.values(ORT_FILES)) {
        const data = readFileSync(`voices/ort/${file}`);
        expect(await sha384(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer), file)
          .toBe(hash);
      }
    });

  it('returns a file whose hash matches', async () => {
    const file = bytes('export default {}');
    const got = await verifiedBytes('https://cdn.example/a.mjs', await sha384(file),
      serve({ 'https://cdn.example/a.mjs': file }));
    expect(new Uint8Array(got)).toEqual(new Uint8Array(file));
  });

  it('refuses a file whose hash doesn\'t match, naming it', async () => {
    const expected = await sha384(bytes('the real runtime'));
    await expect(verifiedBytes('https://evil.example/ort.wasm.min.mjs', expected,
      serve({ 'https://evil.example/ort.wasm.min.mjs': bytes('fetch("/account")') })))
      .rejects.toThrow(/evil\.example\/ort\.wasm\.min\.mjs isn't onnxruntime-web/);
  });

  it('fails on a missing file', async () => {
    await expect(verifiedBytes('https://cdn.example/gone.mjs', 'x', serve({})))
      .rejects.toThrow(/404/);
  });

  it('refuses the whole runtime if any one file is wrong', async () => {
    // Stand-ins for the real files can't match the pinned hashes, so every
    // file here is "wrong"; the point is that nothing comes back
    const folder = 'https://cdn.example/ort/';
    const files = Object.fromEntries(Object.values(ORT_FILES)
      .map(({ file }) => [folder + file, bytes(`not ${file}`)]));
    const created = vi.spyOn(URL, 'createObjectURL');
    await expect(loadVerifiedRuntime(folder, serve(files))).rejects.toThrow(/isn't onnxruntime-web/);
    expect(created).not.toHaveBeenCalled();
    created.mockRestore();
  });
});

// INSECURE HTTP: on a page that isn't secure, the browser's crypto.subtle
// isn't there. Without the site's opt-in, the runtime is refused before
// anything is fetched; with it, the same check runs with our own SHA-384.
describe('the runtime check on a plain-HTTP page', () => {
  /** A page without crypto.subtle, as a plain-HTTP page is */
  const insecure = () => vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
  afterEach(() => vi.unstubAllGlobals());

  it('can check only with the site\'s opt-in', () => {
    expect(canVerify(false)).toBe(true);
    insecure();
    expect(canVerify(false)).toBe(false);
    expect(canVerify(true)).toBe(true);
  });

  it('refuses the runtime without the opt-in, before fetching anything', async () => {
    insecure();
    const fetchFn = serve({});
    await expect(loadVerifiedRuntime('https://cdn.example/ort/', fetchFn))
      .rejects.toThrow(/need a secure \(HTTPS\) page.*nothing was downloaded/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('with the opt-in, still checks every file, with its own SHA-384', async () => {
    const file = bytes('export default {}');
    const expected = await sha384(file);  // the browser's, before it's taken away
    insecure();
    // The same hash without crypto.subtle
    expect(await sha384(file)).toBe(expected);
    const got = await verifiedBytes('http://intranet.example/a.mjs', expected,
      serve({ 'http://intranet.example/a.mjs': file }));
    expect(new Uint8Array(got)).toEqual(new Uint8Array(file));
    // And still refuses a wrong file
    await expect(verifiedBytes('http://intranet.example/a.mjs', expected,
      serve({ 'http://intranet.example/a.mjs': bytes('something else') }))).rejects.toThrow(/isn't onnxruntime-web/);
  });
});
