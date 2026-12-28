#!/bin/sh
# Print the SHA-384 hashes of onnxruntime-web's three files, for ORT_FILES in
# lib/speech/hosted/runtime_integrity.ts. Run it after upgrading
# onnxruntime-web: change the version in scripts/fetch-models.sh, run that to
# download the new files into voices/ort/, then run this and paste the
# hashes (and the new version into ORT_VERSION).
#
# Check the files are genuine first: jsDelivr lists each published file's
# SHA-256 at https://data.jsdelivr.com/v1/packages/npm/onnxruntime-web@<version>?structure=flat
# (this script prints the SHA-256 too, to compare).
#
# Usage: sh scripts/runtime-hashes.sh [folder]   (default: voices/ort)
set -eu
cd "$(dirname "$0")/.."
DIR=${1:-voices/ort}

for f in ort.wasm.min.mjs ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm; do
  sha384=$(openssl dgst -sha384 -binary "$DIR/$f" | base64)
  sha256=$(openssl dgst -sha256 -binary "$DIR/$f" | base64)
  echo "$f"
  echo "  sha384: '$sha384'"
  echo "  sha256 (to compare with jsDelivr): $sha256"
done
