#!/bin/sh
# order.wasm과 표시를 다시 만든다. src나 offer.json을 고친 뒤 돌린다.
cd "$(dirname "$0")" && cargo build --release --quiet --target wasm32-unknown-unknown --lib && cp target/wasm32-unknown-unknown/release/hiob_video.wasm order.wasm && node mark.mjs
