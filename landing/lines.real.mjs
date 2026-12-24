// 진짜 모델로 첫마디를 써 본다. 시험 묶음에는 넣지 않는다(한 번에 약 1원씩 든다).
// 쓰기: CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node landing/lines.real.mjs ["물음" …]
import { readFile } from "node:fs/promises";
import { takeLines } from "./lines.mjs";
const ORDER = new WebAssembly.Module(await readFile(new URL("./video/order.wasm", import.meta.url)));
const { CLOUDFLARE_API_TOKEN: T, CLOUDFLARE_ACCOUNT_ID: A, SHOW } = process.env;
const ASKS = process.argv.length > 2 ? process.argv.slice(2) : [
  "부천에서 손만두 팔아요. 새벽에 피를 직접 밀어요",
  "반려견 미용 1인샵입니다 한 번에 한 마리만 받아요 겁 많은 아이는 쉬었다 해요",
  "충전식 예초기 3.2kg 배터리 2개 포함",
  "동네 헬스장 24시간 열어요. 관장이 직접 자세 봐줌",
  "수제 가죽 카드지갑, 이름 각인해드려요",
  "엑셀 과외 합니다. 직장인 대상, 퇴근 후 온라인",
  "제주 감귤 농사지어요. 못난이만 모아서 팔아요",
  "이사 청소 업체입니다. 곰팡이 제거까지 해요",
  "아기 이유식 배달. 아침마다 만들어서 보내요",
  "중고차 매매합니다 성능기록부 다 보여드려요",
  "hi-ob.com/first",
  "https://www.sungsimdang.co.kr/",
  "https://ohou.se",
  "https://smartstore.naver.com/",
  "https://www.oliveyoung.co.kr/store/main/main.do",
  "https://www.aesop.com/kr/",
  "https://brand.naver.com/cuckoo",
];
const calls = [];
const AI = {
  run: async (model, q) => {
    const t = Date.now();
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${A}/ai/run/${model}`, { method: "POST", headers: { Authorization: `Bearer ${T}` }, body: JSON.stringify(q) });
    if (q.stream && r.ok) { calls.push({ prompt_tokens: 900, completion_tokens: 330 }); return r.body; }
    const { result, errors } = await r.json();
    if (!result) throw new Error(JSON.stringify(errors));
    calls.push({ ms: Date.now() - t, ...result.usage });
    if (SHOW) console.log(result.response ?? result.choices?.[0]?.message?.content);
    return result;
  },
};
const env = { ORDER, AI, DB: { prepare: () => ({ bind: () => ({ first: async () => ({ n: 1 }) }) }) }, KEEP: { match: async () => null, put: async () => {} } };
const out = [], queue = [...ASKS];
async function worker() {
  for (let what = queue.shift(); what; what = queue.shift()) {
    const t = Date.now();
    const r = await takeLines(new Request("https://hi-ob.com/lines", { method: "POST", headers: { origin: "https://hi-ob.com" }, body: JSON.stringify({ what }) }), env, { waitUntil: () => {} });
    const rows = (await r.text()).trim().split("\n").map((x) => JSON.parse(x));
    out.push({ what, s: ((Date.now() - t) / 1000).toFixed(1), rows });
  }
}
await Promise.all([worker(), worker(), worker(), worker(), worker()]);
for (const { what, s, rows } of out) {
  const a = rows.at(-1);
  console.log(`\n■ ${what} (${s}초)${rows.length > 1 ? ` 읽음: ${rows[0].read}` : ""}`);
  if (a.error) { console.log("  ✕", a.error.code, a.error.say); continue; }
  console.log("  이름:", a.name);
  for (const l of a.lines) console.log(`  [${l.way}] ${l.hook} / ${l.feel} / ${l.answer}`);
}
const cost = calls.reduce((n, c) => n + (c.prompt_tokens * 0.3 + c.completion_tokens * 1.2) / 1e6, 0);
const got = (n) => out.filter((o) => o.rows.at(-1).lines?.length === n).length;
console.log(`\n물음 ${out.length}, 부름 ${calls.length}, 세 개 ${got(3)}, 두 개 ${got(2)}, 못 씀 ${out.filter((o) => o.rows.at(-1).error).length}, 비용 $${cost.toFixed(4)}`);
