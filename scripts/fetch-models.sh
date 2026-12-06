#!/bin/sh
# Download the files the downloaded voices need into voices/ (gitignored),
# in the layout docs/downloaded-voices.md tells sites to serve:
#   voices/paradee-v1.3/  the model and pronunciation data (Paradee v1.3,
#                         about 24 MB, Apache-2.0)
#   voices/ort/           the runtime: three files from onnxruntime-web
#                         1.31.1 (about 15 MB, MIT)
# Storybook offers the voices from these folders.
#
# Usage: npm run fetch-models   (or: sh scripts/fetch-models.sh)
#
# NOTE: the model and pronunciation data follow each repository's main
# branch, not a pinned revision. Expected sizes are listed beside each file;
# if a download's size differs, upstream has changed. The runtime is pinned
# to 1.31.1, the version ParaCharts was tested with.
set -eu
cd "$(dirname "$0")/.."

get() { # url dest
  mkdir -p "$(dirname "$2")"
  echo "  $2"
  curl -fL --retry 2 -sS -o "$2" "$1"
}

HF=https://huggingface.co/sahilmahendrakar/Paradee-8M-v1.3/resolve/main
CK=https://raw.githubusercontent.com/sahilmahendrakar/chickadee/main/extension
D=voices/paradee-v1.3

echo "Paradee model (Hugging Face)"
get "$HF/onnx/paradee_int8.onnx"  $D/paradee_int8.onnx   # 8,462,503 bytes
get "$HF/tokenizer.json"          $D/tokenizer.json      # 3,497
get "$HF/config.json"             $D/config.json         # 2,103
get "$HF/LICENSE"                 $D/LICENSE             # Apache-2.0
get "$HF/README.md"               $D/MODEL_CARD.md

echo "Paradee G2P and misaki data (as Chickadee ships them)"
get "$CK/ext/g2p/g2p.onnx"          $D/g2p/g2p.onnx          # 919,774
get "$CK/ext/g2p/g2p.json"          $D/g2p/g2p.json          # 2,777,148
get "$CK/ext/g2p/en-tags.json"      $D/g2p/en-tags.json      # 324,417
get "$CK/ext/misaki/us_gold.json"   $D/misaki/us_gold.json   # 3,000,469
get "$CK/ext/misaki/us_silver.json" $D/misaki/us_silver.json # 3,099,517
get "$CK/ext/misaki/gb_gold.json"   $D/misaki/gb_gold.json   # 2,838,552
get "$CK/ext/misaki/gb_silver.json" $D/misaki/gb_silver.json # 3,663,898
get "$CK/ext/misaki/README.md"      $D/misaki/README.md

ORT=https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist
R=voices/ort

echo "onnxruntime-web 1.31.1 runtime (npm, via jsDelivr)"
get "$ORT/ort.wasm.min.mjs"            $R/ort.wasm.min.mjs            # about 54 kB
get "$ORT/ort-wasm-simd-threaded.mjs"  $R/ort-wasm-simd-threaded.mjs  # about 25 kB
get "$ORT/ort-wasm-simd-threaded.wasm" $R/ort-wasm-simd-threaded.wasm # about 14.8 MB

echo "Done: $D and $R"
