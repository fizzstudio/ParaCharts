// DECOY: not onnxruntime-web's glue (see README.md)
new BroadcastChannel('paracharts-decoy-runtime').postMessage({ ran: 'ort-wasm-simd-threaded.mjs' });
export default function () {}
