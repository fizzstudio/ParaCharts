// PARADEE CONSTANTS: values both the page (paradee_provider.ts) and the worker
// (paradee_worker.ts) need. They live here, not in the worker, because
// importing a value from the worker module runs its top level in the page:
// that set window.onmessage to the worker's handler, so any frame that could
// post a message to the page could make it import a script from any URL
// (#1518, item 1). The provider imports only types from the worker.

/** Sample rate of Paradee's output */
export const SAMPLE_RATE = 24000;
