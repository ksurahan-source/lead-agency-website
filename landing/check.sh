#!/bin/sh
# 모든 시험: Rust, 서버, 옛 홈페이지, 화면. 쓰기: landing/check.sh [사진 폴더]
cd "$(dirname "$0")/.." || exit 1; O=$(mktemp -d); export SHOTS="$1"
(cd landing/video && cargo test > "$O/rust" 2>&1); (cd landing/track && cargo test >> "$O/rust" 2>&1); landing/video/wasm.sh || exit 1
(node landing/build.mjs > "$O/build1" 2>&1) & (VIDEO_DRAFT=1 node landing/build.mjs > "$O/build2" 2>&1) & wait
grep -hE "Error|만들지" "$O/build1" "$O/build2"
node --test landing/*.test.mjs test/*.test.mjs > "$O/node" 2>&1 & node --test --test-timeout=60000 landing/track.browser.mjs > "$O/track" 2>&1 & wait
for p in 0 1; do PARTS=2 PART=$p node --test --test-timeout=20000 landing/home.browser.mjs > "$O/home$p" 2>&1 & done; wait
for p in 0 1 2; do PARTS=3 PART=$p node --test --test-timeout=30000 landing/video.browser.mjs > "$O/browser$p" 2>&1 & done; wait
echo "Rust: $(grep -oE '[0-9]+ passed' "$O/rust" | awk '{s+=$1}END{print s}') 통과, 실패 $(grep -c 'FAILED\|^error' "$O/rust")"; grep -A3 panicked "$O/rust"
for n in node track home0 home1 browser0 browser1 browser2; do echo "$n: $(grep -E '^ℹ (pass|fail)' "$O/$n" | tr '\n' ' ')"; grep -E "^✖|AssertionError|TimeoutError|  '|^  \+ " "$O/$n" | sort -u | cut -c1-260; done
