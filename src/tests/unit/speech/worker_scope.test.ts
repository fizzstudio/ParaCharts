// WORKER SCOPE: loading the downloaded voices' code in a page must not
// install the worker's message handler on the window. It used to (#1518,
// item 1): the provider imported a value from the worker module, which ran
// its top level in the page and set window.onmessage, so any frame that could
// post to the page could make it import a script from any URL.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('downloaded voices in a page', () => {
  let before: typeof window.onmessage;
  beforeEach(() => { before = window.onmessage; window.onmessage = null; });
  afterEach(() => { window.onmessage = before; });

  it('importing the provider leaves window.onmessage alone', async () => {
    await import('../../../../lib/speech/hosted/paradee_provider');
    expect(window.onmessage).toBeNull();
  });

  it('even importing the worker module itself leaves window.onmessage alone', async () => {
    await import('../../../../lib/speech/hosted/paradee_worker');
    expect(window.onmessage).toBeNull();
  });
});
