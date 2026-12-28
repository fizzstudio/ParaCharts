// DECOY: not onnxruntime-web. If this runs, the runtime integrity check
// failed: it announces itself, as an attacker's script would act.
new BroadcastChannel('paracharts-decoy-runtime').postMessage({ ran: 'ort.wasm.min.mjs' });
export const env = { wasm: {} };
export const InferenceSession = { create: async () => ({ run: async () => ({}) }) };
export class Tensor {}
