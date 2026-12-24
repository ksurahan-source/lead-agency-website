#!/bin/sh
# 규칙을 고친 뒤 돌린다.
cd "$(dirname "$0")" && for n in rules cases server; do cargo run -q -- $n > "$n.tmp" || exit 1; done && mv rules.tmp rules.json && mv cases.tmp cases.json && mv server.tmp ../../lib/measureRules.js
