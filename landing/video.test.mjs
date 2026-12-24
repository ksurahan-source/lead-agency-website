// 접수 서버: 진짜 SQLite와 진짜 Rust 판정으로 시험한다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import worker from "./worker.mjs";
const ORDER = new WebAssembly.Module(await readFile(new URL("./video/order.wasm", import.meta.url)));
const page = "<!doctype html><title>video</title>";
function world({ down = false, tell = null, published = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE leads (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,company TEXT,inquiry TEXT,status TEXT DEFAULT 'new',source TEXT,source_id TEXT,metadata TEXT,ad_source TEXT,created_at DATETIME DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME); CREATE UNIQUE INDEX idx_leads_source_id ON leads(source_id) WHERE source_id IS NOT NULL; CREATE TABLE acts (day TEXT, event TEXT, product TEXT, path TEXT, campaign TEXT, ad TEXT, n INTEGER, told INTEGER, PRIMARY KEY (day,event,product,path,campaign,ad));");
  const DB = { prepare(sql) { const go = (args) => ({ bind: (...a) => go(a), async run() { if (DB.down) throw new Error("D1 down"); const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; }, async first() { if (DB.down) throw new Error("D1 down"); return db.prepare(sql).get(...args) ?? null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }); return go([]); }, down };
  const later = []; const sent = [];
  const env = { DB, ORDER, OWNER_MAIL: "owner@hi-ob.com", ORDER_FROM: "order@hi-ob.com", TELL: async (from, to, raw) => { if (tell) await tell(); sent.push({ from, to, raw }); },
    ASSETS: { fetch: async (r) => { const p = new URL(r.url).pathname; return p === "/first.html" && published ? new Response(page, { headers: { "content-type": "text/html" } }) : new Response("no", { status: 404 }); } } };
  const ctx = { waitUntil: (p) => later.push(p) };
  const post = async (body, headers = {}, method = "POST") => { const r = await worker.fetch(new Request("https://hi-ob.com/first/ask", { method, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined, headers: { origin: "https://hi-ob.com", "content-type": "application/json", ...headers } }), env, ctx); await Promise.all(later.splice(0)); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };
  return { db, DB, env, sent, post, rows: () => db.prepare("SELECT * FROM leads").all(), cron: () => worker.scheduled({}, env, ctx) };
}
const order = (o = {}) => ({ id: crypto.randomUUID(), product: "shop.kr/1", reach: "010-1234-5678", agree: true, trap: "", ...o });

test("the page opens, and one address is kept", async () => {
  const { env } = world();
  const r = await worker.fetch(new Request("https://hi-ob.com/first"), env); assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /utf-8/); assert.match(r.headers.get("cache-control"), /must-revalidate/);
  const s = await worker.fetch(new Request("https://hi-ob.com/first/"), env); assert.equal(s.status, 308); assert.equal(s.headers.get("location"), "https://hi-ob.com/first");
});
test("before the owner decides, the address says there is nothing", async () => { const r = await worker.fetch(new Request("https://hi-ob.com/first"), world({ published: false }).env); assert.equal(r.status, 404); assert.equal(r.headers.get("cache-control"), "no-store"); });
test("an order is kept once however many times it is sent", async () => { const w = world(); const o = order(); const all = await Promise.all(Array.from({ length: 10 }, () => w.post(o))); assert.ok(all.every((r) => r.status === 200 && r.body.id === o.id)); assert.equal(w.rows().length, 1); assert.equal(w.sent.length, 1); const [l] = w.rows(); assert.equal(l.source, "first-video"); assert.equal(l.phone, "010-1234-5678"); assert.match(l.inquiry, /shop\.kr/); });
test("ten different people are ten orders", async () => { const w = world(); for (let i = 0; i < 10; i++) assert.equal((await w.post(order({ reach: `010-1234-56${10 + i}` }))).status, 200); assert.equal(w.rows().length, 10); assert.equal(w.sent.length, 10); });
test("when it cannot be kept, it never says it was received", async () => { const w = world({ down: true }); const r = await w.post(order()); assert.equal(r.status, 503); assert.ok(!r.body.id); assert.match(r.body.error.say, /support@/); assert.equal(w.sent.length, 0); });
test("a failed letter does not lose the order and goes again later", async () => { let broken = true; const w = world({ tell: async () => { if (broken) throw new Error("mail"); } }); assert.equal((await w.post(order())).status, 200); assert.equal(w.sent.length, 0); assert.equal(w.rows().length, 1); broken = false; await w.cron(); assert.equal(w.sent.length, 1); await w.cron(); assert.equal(w.sent.length, 1, "같은 편지를 두 번 보내지 않는다"); });
test("without an address to write to, the order is still kept", async () => { const w = world(); delete w.env.OWNER_MAIL; assert.equal((await w.post(order())).status, 200); assert.equal(w.rows().length, 1); w.env.OWNER_MAIL = "o@hi-ob.com"; await w.cron(); assert.equal(w.sent.length, 1); });
test("mistakes, robots, other sites, big bodies and other methods", async () => {
  const w = world(); const bad = await w.post(order({ reach: "010-12" })); assert.equal(bad.status, 400); assert.equal(bad.body.error.field, "reach");
  assert.equal((await w.post(order({ trap: "x" }))).status, 200); assert.equal((await w.post(order(), { origin: "https://evil.example" })).status, 403); assert.equal((await w.post("x".repeat(40000))).status, 413); assert.equal((await w.post(null, {}, "GET")).status, 405); assert.equal((await w.post("nope")).status, 400); assert.equal(w.rows().length, 1); assert.match(w.rows()[0].inquiry, /기계일 수/);
});
test("one person cannot fill the book, and a repeat of a kept order still answers", async () => { const w = world(); const first = order(); await w.post(first); for (let i = 0; i < 4; i++) await w.post(order()); assert.equal((await w.post(order())).status, 429); assert.equal((await w.post(first)).status, 200); assert.equal(w.rows().length, 5); });
test("answers are never cached and carry the safety headers", async () => { const r = await world().post(order()); assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("x-content-type-options"), "nosniff"); });
test("what was promised to be erased is erased, and only that", async () => { const w = world(); const a = order(), b = order({ reach: "a@b.kr" }); await w.post(a); await w.post(b); w.db.prepare("UPDATE leads SET created_at=datetime('now','-400 days') WHERE id=?").run(a.id); w.db.exec("INSERT INTO leads (id,name,email,phone,source,created_at) VALUES ('old','김','k@k.kr','010','hi-op',datetime('now','-900 days')); UPDATE leads SET ad_source='fbclid=F'; INSERT INTO acts (day,event) VALUES (date('now','-400 days'),'PageView'),(date('now'),'Lead')"); await w.cron(); const [x, y, z] = [a.id, b.id, "old"].map((id) => w.rows().find((r) => r.id === id)); assert.equal(x.phone + x.email + x.inquiry, ""); assert.equal(x.ad_source, null); assert.equal(y.ad_source, "fbclid=F"); assert.deepEqual(w.db.prepare("SELECT event FROM acts").all().map((r) => r.event), ["Lead"]); assert.equal(y.email, "a@b.kr"); assert.equal(z.email, "k@k.kr"); });
// 공격 점검
test("a corrected number replaces the old one and the owner is told again", async () => { const w = world(); const o = order(); await w.post(o); const r = await w.post({ ...o, reach: "010-9999-8888" }); assert.equal(r.status, 200); assert.equal(r.body.reach, "010-9999-8888"); assert.equal(w.rows().length, 1); assert.equal(w.rows()[0].phone, "010-9999-8888"); assert.equal(w.sent.length, 2); });
test("while the page is closed, nothing can be written", async () => { const w = world({ published: false }); assert.equal((await w.post(order())).status, 404); assert.equal(w.rows().length, 0); assert.equal(w.sent.length, 0); });
test("a flood of made-up people does not turn a real one away", async () => { const w = world(); for (let i = 0; i < 70; i++) await w.post(order({ reach: `010-2000-${1000 + i}` })); const r = await w.post(order({ reach: "real@shop.kr" })); assert.equal(r.status, 200); assert.equal(w.rows().length, 71); assert.ok(w.sent.length <= 61, `편지 ${w.sent.length}통`); });
test("one line cannot send without end", async () => { const w = world(); const seen = {}; w.env.GATE = { limit: async ({ key }) => ({ success: (seen[key] = (seen[key] || 0) + 1) <= 3 }) }; const from = (ip, i) => w.post(order({ reach: `010-3000-${1000 + i}` }), { "cf-connecting-ip": ip }); for (let i = 0; i < 3; i++) assert.equal((await from("1.1.1.1", i)).status, 200); assert.equal((await from("1.1.1.1", 4)).status, 429); assert.equal((await from("2.2.2.2", 5)).status, 200); });
test("the same person at once is still held to the limit", async () => { const w = world(); const all = await Promise.all(Array.from({ length: 40 }, () => w.post(order()))); assert.equal(w.rows().length, 5); assert.equal(all.filter((r) => r.status === 429).length, 35); });
test("a letter that cannot be written is not marked as sent, and one that went is not sent again", async () => { const w = world(); w.env.OWNER_MAIL = "대표@hi-ob.com"; await w.post(order()); assert.equal(w.sent.length, 0); assert.notEqual(w.rows()[0].metadata, "told"); w.env.OWNER_MAIL = "o@hi-ob.com"; const real = w.DB.prepare; w.DB.prepare = (sql) => { if (sql.includes("'told'")) throw new Error("기록 실패"); return real(sql); }; await w.cron(); assert.equal(w.sent.length, 1); await w.cron(); await w.cron(); assert.equal(w.sent.length, 1); });
test("an old order still gets its letter", async () => { const w = world(); delete w.env.OWNER_MAIL; const o = order(); await w.post(o); w.db.prepare("UPDATE leads SET created_at=datetime('now','-20 days')").run(); w.env.OWNER_MAIL = "o@hi-ob.com"; await w.cron(); assert.equal(w.sent.length, 1); });
test("the order never looks like a Meta lead", async () => { const w = world(); await w.post(order()); assert.equal(w.rows()[0].source_id, null); const { buildLeadStageEvent } = await import("../lib/metaLeadStages.js"); assert.equal(await buildLeadStageEvent(w.rows()[0], "paid"), null, "이 접수의 연락처는 Meta로 가지 않는다"); });
test("sound files answer a range the way Safari asks", async () => { const { mediaRange } = await import("./media-range.mjs"); const r = await mediaRange(new Request("https://hi-ob.com/site/media/a.m4a", { headers: { range: "bytes=0-1" } }), new Response("abcdef", { headers: { "content-length": "6" } })); assert.equal(r.status, 206); });
test("the judge in the box is the judge in the source", async () => { const { sourceMark } = await import("./video/mark.mjs"); assert.equal((await readFile(new URL("./video/order.wasm.mark", import.meta.url), "utf8")).trim(), await sourceMark(), "landing/video/wasm.sh를 돌려 다시 만든다"); });
// 두 번째 공격 점검
const textOf = (raw) => Buffer.from(raw.split("\r\n\r\n")[1].replace(/\s/g, ""), "base64").toString("utf8");
test("people who came during a flood reach the owner in one letter afterwards", async () => { const w = world(); for (let i = 0; i < 70; i++) await w.post(order({ reach: `010-2000-${1000 + i}` })); await w.post(order({ reach: "real@shop.kr" })); const before = w.sent.length; await w.cron(); assert.equal(w.sent.length, before, "몰리는 동안에는 기다린다"); w.db.exec("UPDATE leads SET created_at=datetime('now','-2 hours')"); await w.cron(); assert.equal(w.sent.length, before + 1); assert.match(textOf(w.sent.at(-1).raw), /real@shop\.kr/); await w.cron(); assert.equal(w.sent.length, before + 1); });
test("a number corrected while the first letter is going is told too", async () => { const o = order(); let first = true, w; w = world({ tell: async () => { if (first) { first = false; const later = w.env.TELL; w.env.TELL = async () => { throw new Error("mail"); }; await w.post({ ...o, reach: "010-9999-9999" }); w.env.TELL = later; } } }); await w.post(o); await w.cron(); assert.match(textOf(w.sent.at(-1).raw), /010-9999-9999/); });
test("a broken gate or missing page store answers plainly and keeps the order when it can", async () => { const w = world(); w.env.GATE = { limit: async () => { throw new Error("gate"); } }; assert.equal((await w.post(order())).status, 200); assert.equal(w.rows().length, 1); w.env.ASSETS = { fetch: async () => { throw new Error("assets"); } }; const r = await w.post(order()); assert.equal(r.status, 503); assert.match(r.body.error.say, /support@/); });
test("two different contents at once: what is answered is what is kept", async () => { const w = world(); const o = order(); const [a, b] = await Promise.all([w.post(o), w.post({ ...o, reach: "010-7777-7777" })]); assert.equal(w.rows().length, 1); assert.ok([a.body.reach, b.body.reach].includes(w.rows()[0].phone)); assert.equal(b.body.reach, w.rows()[0].phone, "나중에 고친 것이 남는다"); });
test("the page is not published while letters cannot go", async () => { const { lettersReady } = await import("./video/letters.mjs"); assert.equal(lettersReady('name = "x"'), false); assert.equal(lettersReady('[vars]\nOWNER_MAIL = "a@b.kr"\nORDER_FROM = "order@hi-ob.com"\n[[send_email]]\nname = "MAIL"'), true); assert.equal(lettersReady('[vars]\nOWNER_MAIL = ""\nORDER_FROM = "o@h.com"\n[[send_email]]\nname = "MAIL"'), false); });
// 마지막 개선
test("even when the page is taken down, the promise to erase and the waiting letters are kept", async () => { const w = world(); const o = order(); delete w.env.OWNER_MAIL; await w.post(o); w.db.prepare("UPDATE leads SET created_at=datetime('now','-400 days')").run(); const p = order(); await w.post(p); w.env.OWNER_MAIL = "o@hi-ob.com"; w.env.ASSETS = { fetch: async () => new Response("no", { status: 404 }) }; await w.cron(); assert.equal(w.rows().find((r) => r.id === o.id).phone, ""); assert.ok(w.sent.some((s) => textOf(s.raw).includes(p.id))); });
test("a corrected letter is not taken for a copy of the first", async () => { const w = world(); const o = order(); await w.post(o); await w.post({ ...o, reach: "010-9999-8888" }); const ids = w.sent.map((s) => /Message-ID: (\S+)/.exec(s.raw)[1]); assert.equal(new Set(ids).size, 2); assert.match(textOf(w.sent[1].raw), /12개월/); });
test("an undecided page never stops the homepage from being built", async () => { const { openValues, sellerShown } = await import("./video/letters.mjs"); assert.deepEqual(openValues('{"undecided":["days"]}'), ["days"]); assert.deepEqual(openValues('{"undecided":[]}'), []); assert.equal(sellerShown("사업자등록번호: 1-2-3", "1-2-3"), true); assert.equal(sellerShown("사업자등록번호: 1-2-3", "9-9-9"), false); assert.equal(sellerShown("사업자등록번호: 1-2-3", ""), false); });
test("the owner confirmed eight values on 2026-12-24; and nothing is left open since the privacy notice went live", async () => {
  const offer = JSON.parse(await readFile(new URL("./video/offer.json", import.meta.url), "utf8"));
  assert.deepEqual(offer.undecided, []);
  assert.deepEqual(offer.first, { won: 50000, times: 1, seconds: 30, days: 3, edits: 1, months: 12, pay: "대본을 보고 정하신 뒤", reply: "영업일 하루" });
  assert.deepEqual(offer.packs.map((p) => [p.films, p.won]), [[3, 190000], [8, 490000], [18, 990000]]);
});
test("HIOB sells the first film: its own details stand at the foot of this page, and the homepage footer is not borrowed", async () => {
  const [offer, html, build] = await Promise.all(["./video/offer.json", "./video/page.html", "./build.mjs"].map((f) => readFile(new URL(f, import.meta.url), "utf8")));
  const foot = html.match(/<div class="footer-biz"[\s\S]*?<\/div>/)?.[0] ?? "";
  assert.equal(JSON.parse(offer).seller, "862-32-01771");
  for (const own of ["히옵(HIOB)", "862-32-01771", "최수라한", "부림로 28-13, 202호", "070-8983-8465", "support@hi-ob.com"]) assert.ok(foot.includes(own), own);
  assert.doesNotMatch(html, /부림트레이딩|481-54-00634|박청운/);
  assert.doesNotMatch(build, /<!-- BIZ -->/);
});
test("order letters go to the support address, and the public repository holds no private mailbox", async () => {
  const { lettersReady } = await import("./video/letters.mjs");
  const toml = await readFile(new URL("./wrangler.toml", import.meta.url), "utf8");
  assert.equal(lettersReady(toml), true);
  assert.match(toml, /^OWNER_MAIL = "support@hi-ob\.com"$/m);
  assert.match(toml, /^ORDER_FROM = "order@hi-ob\.com"$/m);
  assert.doesNotMatch(toml, /@gmail\.com/);
});
test("the order page carries the one HIOB logo", async () => {
  const [page, logo, built] = await Promise.all(["./video/page.html", "./src/logo.html", "./dist-draft/first.html"].map((f) => readFile(new URL(f, import.meta.url), "utf8")));
  assert.match(page, /<a class="mark"[^>]*><!-- LOGO --><\/a>/); assert.ok(built.includes(logo.trim()));
});
test("outside tags are allowed only in the frame, and only our pages may open it", async () => {
  const w = world(), get = async (path) => (await worker.fetch(new Request(`https://hi-ob.com${path}`), w.env, { waitUntil() {} })).headers;
  for (const path of ["/", "/first", "/erp"]) { const h = await get(path); assert.doesNotMatch(h.get("Content-Security-Policy"), /google|facebook|run\.app/); assert.equal(h.get("X-Frame-Options"), "DENY"); }
  assert.equal((await worker.fetch(new Request("https://hi-ob.com/site/tags.html"), w.env, { waitUntil() {} })).status, 404, "우리 페이지와 같은 주소에서 열리면 격리가 아니다"); assert.equal((await worker.fetch(new Request("https://tags.hi-ob.com/first"), w.env, { waitUntil() {} })).status, 404);
  const frame = (await worker.fetch(new Request("https://tags.hi-ob.com/site/tags.html"), w.env, { waitUntil() {} })).headers, rule = frame.get("Content-Security-Policy"); assert.match(rule, /connect\.facebook\.net/); for (const part of ["img-src", "connect-src"]) assert.match(rule, new RegExp(`${part} [^;]*https://analytics\\.google\\.com`)); assert.match(rule, /frame-ancestors https:\/\/hi-ob\.com https:\/\/studio\.hi-ob\.com https:\/\/erp\.hi-ob\.com$/); assert.doesNotMatch(rule, /script-src[^;]*unsafe|https:[; ]/); assert.equal(frame.get("X-Frame-Options"), null);
});
test("contacts are erased on time even when the ad numbers cannot be", async () => { const w = world(), a = order(); await w.post(a); w.db.exec("UPDATE leads SET created_at=datetime('now','-400 days'); ALTER TABLE leads DROP COLUMN ad_source; DROP TABLE acts"); await w.cron(); assert.equal(w.rows()[0].phone + w.rows()[0].email, ""); });
test("ad numbers of every order go after a year", async () => { const w = world(); w.db.exec("INSERT INTO leads (id,name,email,phone,source,ad_source,created_at) VALUES ('old','김','k@k.kr','010','hi-op','fbclid=F',datetime('now','-400 days')),('new','김','k@k.kr','010','hi-op','fbclid=F',datetime('now'))"); await w.cron(); assert.deepEqual(w.rows().map((r) => [r.id, r.ad_source, r.email]), [["old", null, "k@k.kr"], ["new", "fbclid=F", "k@k.kr"]]); });
test("each opening of a public page is counted by ad, with nothing about the person", async () => {
  const w = world(), later = [], open = (path, headers = { "sec-fetch-dest": "document", cookie: "hiob_v=me" }, method = "GET") => worker.fetch(new Request(`https://hi-ob.com${path}`, { method, headers }), w.env, { waitUntil: (p) => later.push(p) });
  await open("/first?utm_campaign=c1&utm_content=H01&fbclid=SECRET"); await open("/first?utm_campaign=c1&utm_content=H01"); await open("/first", {}); await open("/first", { "sec-fetch-dest": "document" }, "HEAD"); await open("/site/none.js"); await Promise.all(later);
  assert.deepEqual(w.db.prepare("SELECT event, product, path, campaign, ad, n FROM acts").all().map((r) => ({ ...r })), [{ event: "Load", product: "video", path: "/first", campaign: "c1", ad: "H01", n: 2 }]);
  w.db.exec("DROP TABLE acts"); assert.equal((await open("/first")).status, 200); await Promise.all(later);
});
test("opening a page again from the browser's own copy is counted too", async () => { const w = world(), later = [], env = { ...w.env, ASSETS: { fetch: async () => new Response(null, { status: 304 }) } }; await worker.fetch(new Request("https://hi-ob.com/first", { headers: { "sec-fetch-dest": "document" } }), env, { waitUntil: (p) => later.push(p) }); await Promise.all(later); assert.equal(w.db.prepare("SELECT sum(n) n FROM acts").get().n, 1); });
