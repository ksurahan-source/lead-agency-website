// 첫마디 쓰기: 페이지를 가져오고 모델을 부르는 길. 바깥은 모두 가짜다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { takeLines, pageAt } from "./lines.mjs";
const ORDER = new WebAssembly.Module(await readFile(new URL("./video/order.wasm", import.meta.url)));
const GOOD = { name: "손만두", lines: [
  { hook: "만두는 점심때 사러 가지 마세요.", feel: "들렀다가 빈손으로 나온 날 있으시잖아요.", answer: "새벽에 피를 민 손만두, 오전에 챙겨 두세요." },
  { hook: "어제도 만두집 앞에서 돌아서셨죠?", feel: "늦게 가면 늘 다 팔리고 없잖아요.", answer: "오늘은 오전에 들러 손만두부터 담아 가세요." },
  { hook: "이 만두피, 언제 밀었을까요?", feel: "다들 자는 시간에 불부터 켜거든요.", answer: "새벽에 민 피로 빚은 손만두, 한 팩 맛보세요." }] };
const WORDS = "부천에서 손만두 팔아요. 새벽에 피를 직접 밀어요";
const PAGE = `<html><head><meta charset="utf-8"><title>역곡 손만두</title><meta name="description" content="새벽에 피를 직접 미는 손만두집입니다. 점심이 지나면 자주 떨어지니 미리 전화 주세요. 냉동 포장도 됩니다."></head><body></body></html>`;
function world({ answers = [GOOD], n = 0, gate = true, db = true } = {}) {
  const w = { asked: [], counts: {}, kept: new Map(), waits: [] };
  w.env = { ORDER, LINES_GATE: { limit: async () => ({ success: gate }) },
    AI: { run: async (model, q) => { w.asked.push({ model, q }); const a = answers[Math.min(w.asked.length, answers.length) - 1]; if (a instanceof Error) throw a; if (a === "never") return new Promise(() => {}); return { response: typeof a === "string" ? a : JSON.stringify(a) }; } },
    DB: { prepare: () => ({ bind: (what) => ({ first: async () => { if (!db) throw new Error("down"); w.counts[what] = (w.counts[what] ?? n) + 1; return { n: w.counts[what] }; } }) }) },
    KEEP: { match: async (r) => w.kept.get(r.url)?.clone(), put: async (r, a) => { w.kept.set(r.url, a); } } };
  w.ask = async (what, origin = "https://hi-ob.com") => {
    const r = await takeLines(new Request("https://hi-ob.com/lines", { method: "POST", headers: { origin }, body: JSON.stringify({ what }) }), w.env, { waitUntil: (p) => w.waits.push(p) });
    const said = (await r.text()).trim().split("\n").map((l) => JSON.parse(l)); await Promise.all(w.waits);
    return { status: r.status, said, last: said.at(-1), type: r.headers.get("content-type"), cache: r.headers.get("cache-control") };
  };
  return w;
}
const net = (t, pages) => { const went = []; t.mock.method(globalThis, "fetch", async (url, init) => { went.push({ url: String(url), init }); const p = pages[String(url)]; if (!p) throw new Error("no such page"); return p instanceof Response ? p.clone() : new Response(p, { headers: { "content-type": "text/html" } }); }); return went; };

test("one line of words becomes three openings, and nothing is fetched", async (t) => {
  const went = net(t, {}), w = world(), r = await w.ask(WORDS);
  assert.equal(r.status, 200); assert.equal(r.last.lines.length, 3); assert.equal(r.last.name, "손만두"); assert.equal(went.length, 0); assert.equal(r.cache, "no-store");
  assert.equal(w.counts.asked, 1); assert.equal(w.counts.made, 1);
});
test("an address is read first, and the title is told before the lines come", async (t) => {
  net(t, { "https://shop.kr/": PAGE }); const w = world(), r = await w.ask("shop.kr/");
  assert.deepEqual(r.said[0], { read: "역곡 손만두" }); assert.equal(r.last.lines.length, 3);
  assert.match(w.asked[0].q.messages[1].content, /냉동 포장/);
});
test("a page in the old Korean encoding is read right", async (t) => {
  const bytes = Buffer.concat([Buffer.from('<meta http-equiv="content-type" content="text/html; charset=euc-kr"><title>'), Buffer.from([0xb8, 0xb8, 0xb5, 0xce]), Buffer.from("</title>")]);
  net(t, { "https://old.kr/": new Response(bytes, { headers: { "content-type": "text/html" } }) });
  assert.match(await pageAt("https://old.kr/", () => true), /<title>만두<\/title>/);
});
test("a turn toward an inside address is not followed", async (t) => {
  const went = net(t, { "https://shop.kr/": new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }) });
  const r = await world().ask("https://shop.kr/"); assert.equal(went.length, 1); assert.equal(r.last.error.code, "words"); assert.equal(went[0].init.redirect, "manual");
});
test("turns are followed a few times, not forever", async (t) => {
  const went = net(t, { "https://shop.kr/": new Response(null, { status: 301, headers: { location: "/" } }) });
  assert.equal((await world().ask("https://shop.kr/")).last.error.code, "words"); assert.ok(went.length <= 5);
});
test("what cannot be read asks for one line instead, and no model is paid for", async (t) => {
  for (const p of [new Response("x", { status: 429 }), new Response("%PDF", { headers: { "content-type": "application/pdf" } }), "<div id=app></div>"]) {
    net(t, { "https://shop.kr/": p }); const w = world(), r = await w.ask("https://shop.kr/"); assert.equal(r.last.error.code, "words"); assert.equal(w.asked.length, 0); t.mock.restoreAll();
  }
});
test("a huge page is cut, not swallowed", async (t) => {
  let sent = 0; const body = new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536).fill(97)); if (sent > 50e6) c.close(); } });
  net(t, { "https://big.kr/": new Response(body, { headers: { "content-type": "text/html" } }) }); t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => new Response(body, { headers: { "content-type": "text/html" } }));
  const got = await pageAt("https://big.kr/", () => true); assert.ok(got.length <= 1_000_000); assert.ok(sent < 2e6);
});
test("a weak answer is asked for once more, then told kindly", async () => {
  const w = world({ answers: ["음...", GOOD] }); assert.equal((await w.ask(WORDS)).last.lines.length, 3); assert.equal(w.asked.length, 2);
  const x = world({ answers: ["음..."] }), r = await x.ask(WORDS); assert.equal(r.last.error.code, "words"); assert.equal(x.asked.length, 2); assert.equal(x.counts.made, undefined);
});
test("a broken or silent model is told, not left hanging", async () => {
  assert.equal((await world({ answers: [new Error("down")] }).ask(WORDS)).last.error.code, "later");
  const w = world({ answers: ["never"] }); w.env.LINES_WAIT = 30; assert.equal((await w.ask(WORDS)).last.error.code, "later");
});
test("the same question is not paid for twice in a day", async () => {
  const w = world(); await w.ask(WORDS); const r = await w.ask(WORDS); assert.equal(r.last.lines.length, 3); assert.equal(w.asked.length, 1);
  assert.match([...w.kept.values()][0].headers.get("cache-control"), /max-age=86400/); assert.ok(!decodeURIComponent([...w.kept.keys()][0]).includes("만두"));
});
test("the day's limit, the minute's limit and a lost counter all stop the model", async () => {
  for (const [w, status, code] of [[world({ n: 600 }), 429, "full"], [world({ gate: false }), 429, "slow"], [world({ db: false }), 503, "later"]]) { const r = await w.ask(WORDS); assert.equal(r.status, status); assert.equal(r.last.error.code, code); assert.ok(r.last.error.say.length > 8); assert.equal(w.asked.length, 0); }
});
test("other sites, huge bodies and garbage are refused", async () => {
  const w = world(); assert.equal((await w.ask(WORDS, "https://evil.example")).status, 403); assert.equal((await w.ask("가".repeat(9000))).status, 400);
  assert.equal(w.asked.length, 0);
});

// 1차 개선: 나오는 대로 보여 준다
const sse = (text, size = 7) => new ReadableStream({ start(c) { const e = new TextEncoder(); for (let i = 0; i < text.length; i += size) c.enqueue(e.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(i, i + size) } }] })}\n\n`)); c.enqueue(e.encode("data: [DONE]\n\n")); c.close(); } });
test("each opening is sent as soon as it is finished, and the last word repeats them all", async () => {
  const w = world(); w.env.AI.run = async (_, q) => { assert.equal(q.stream, true); return sse(JSON.stringify(GOOD)); };
  const { said } = await w.ask(WORDS); assert.deepEqual(said.slice(0, 3).map((r) => r.line?.i), [0, 1, 2]); assert.equal(said[0].line.hook, GOOD.lines[0].hook); assert.equal(said.at(-1).lines.length, 3); assert.equal(said.length, 4);
});
test("a stream cut in the middle of a letter is still read", async () => {
  const bytes = new TextEncoder().encode(`data: ${JSON.stringify({ response: JSON.stringify(GOOD) })}\n\n`), w = world();
  w.env.AI.run = async () => new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 5) c.enqueue(bytes.slice(i, i + 5)); c.close(); } });
  assert.equal((await w.ask(WORDS)).last.lines.length, 3);
});
test("a stream that stops coming is given up", async () => { const w = world(); w.env.LINES_WAIT = 60; w.env.AI.run = async () => new ReadableStream({}); assert.equal((await w.ask(WORDS)).last.error.code, "later"); });
test("a blocked mall is named, and words written after the address are enough", async (t) => {
  net(t, { "https://smartstore.naver.com/jam": new Response("", { status: 429 }) }); const w = world(); assert.match((await w.ask("https://smartstore.naver.com/jam")).last.error.say, /네이버/);
  assert.equal((await w.ask(`https://smartstore.naver.com/jam ${WORDS}`)).last.lines.length, 3);
});
test("a stream cut after two openings keeps the two", async () => {
  const w = world(), text = JSON.stringify(GOOD), cut = text.indexOf("},", text.indexOf("},") + 2) + 1; w.env.LINES_WAIT = 80;
  w.env.AI.run = async () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ response: text.slice(0, cut) })}\n\n`)); } });
  assert.equal((await w.ask(WORDS)).last.lines.length, 2);
});
test("dead addresses do not use up everyone's day", async (t) => { net(t, {}); const w = world(); for (let i = 0; i < 5; i += 1) await w.ask(`https://dead${i}.kr/`); assert.equal(w.counts.asked, undefined); assert.equal(w.counts.looked, 5); assert.equal((await w.ask(WORDS)).last.lines.length, 3); });
test("a full day is told even after a page was read", async (t) => { net(t, { "https://shop.kr/": PAGE }); const w = world({ n: 600 }), r = await w.ask("https://shop.kr/"); assert.equal(r.last.error.code, "full"); assert.equal(w.asked.length, 0); });
test("old names of the Korean encoding are read right", async (t) => {
  for (const [head, type] of [["", "text/html; charset=MS949"], ['<script charset="utf-8" src="a.js"></script><meta charset="cp949">', "text/html"]]) { net(t, { "https://old.kr/": new Response(Buffer.concat([Buffer.from(`${head}<title>`), Buffer.from([0xb8, 0xb8, 0xb5, 0xce]), Buffer.from("</title>")]), { headers: { "content-type": type } }) }); assert.match(await pageAt("https://old.kr/", () => true), /<title>만두</); t.mock.restoreAll(); }
});
test("two good openings are kept when the second asking fails", async () => { let n = 0; const w = world(); w.env.AI.run = async () => { n += 1; if (n > 1) throw new Error("down"); return { response: JSON.stringify({ ...GOOD, lines: GOOD.lines.slice(0, 2) }) }; }; assert.equal((await w.ask(WORDS)).last.lines.length, 2); });
test("when the first model is down the spare one answers, under the same rules", async () => {
  const w = world(), models = []; w.env.AI.run = async (model) => { models.push(model); if (models.length === 1) throw new Error("down"); return sse(JSON.stringify(GOOD)); }; const r = await w.ask(WORDS); assert.equal(r.last.lines.length, 3); assert.equal(new Set(models).size, 2);
});
test("one opening shown before the line dies is kept, the spare writes the rest, and a short answer is not kept for the day", async () => {
  const text = JSON.stringify(GOOD), cut = text.indexOf("},") + 1, dies = () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ response: text.slice(0, cut) })}\n\n`)); setTimeout(() => c.error(new Error("cut")), 5); } });
  const w = world(), models = []; w.env.AI.run = async (m) => { models.push(m); return models.length === 1 ? dies() : sse(JSON.stringify({ ...GOOD, lines: GOOD.lines.map((l, i) => (i ? l : { ...l, hook: "만두는 저녁에 사러 오지 마세요." })) })); };
  const r = await w.ask(WORDS); assert.equal(new Set(models).size, 2); assert.equal(r.last.lines.length, 3); assert.equal(r.last.lines[0].hook, GOOD.lines[0].hook); assert.equal(w.kept.size, 1);
  const x = world({ answers: [{ ...GOOD, lines: GOOD.lines.slice(0, 2) }] }); assert.equal((await x.ask(WORDS)).last.lines.length, 2); assert.equal(x.kept.size, 0);
});
