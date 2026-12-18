# Decoy onnxruntime-web

Not onnxruntime-web. Three files with the runtime's names, for `src/tests/browser/runtime_integrity.test.ts`: the voice worker must refuse them (their hashes don't match 1.31.1's) without running them. If `ort.wasm.min.mjs` ever runs, it announces itself on the `paracharts-decoy-runtime` BroadcastChannel, which the test listens to.
