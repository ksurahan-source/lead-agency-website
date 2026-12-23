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
  db.exec("CREATE TABLE leads (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,company TEXT,inquiry TEXT,status TEXT DEFAULT 'new',source TEXT,source_id TEXT,metadata TEXT,created_at DATETIME DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME); CREATE UNIQUE INDEX idx_leads_source_id ON leads(source_id) WHERE source_id IS NOT NULL;");
  const DB = { prepare(sql) { const go = (args) => ({ bind: (...a) => go(a), async run() { if (DB.down) throw new Error("D1 down"); const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; }, async first() { if (DB.down) throw new Error("D1 down"); return db.prepare(sql).get(...args) ?? null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }); return go([]); }, down };
  const later = []; const sent = [];
  const env = { DB, ORDER, OWNER_MAIL: "owner@hi-ob.com", ORDER_FROM: "order@hi-ob.com", TELL: async (from, to, raw) => { if (tell) await tell(); sent.push({ from, to, raw }); },
    ASSETS: { fetch: async (r) => { const p = new URL(r.url).pathname; return p === "/video.html" && published ? new Response(page, { headers: { "content-type": "text/html" } }) : new Response("no", { status: 404 }); } } };
  const ctx = { waitUntil: (p) => later.push(p) };
  const post = async (body, headers = {}, method = "POST") => { const r = await worker.fetch(new Request("https://hi-ob.com/video/ask", { method, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined, headers: { origin: "https://hi-ob.com", "content-type": "application/json", ...headers } }), env, ctx); await Promise.all(later.splice(0)); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };
  return { db, DB, env, sent, post, rows: () => db.prepare("SELECT * FROM leads").all(), cron: () => worker.scheduled({}, env, ctx) };
}
const order = (o = {}) => ({ id: crypto.randomUUID(), product: "shop.kr/1", reach: "010-1234-5678", agree: true, site: "", ...o });

test("the page opens, and one address is kept", async () => {
  const { env } = world();
  const r = await worker.fetch(new Request("https://hi-ob.com/video"), env); assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /utf-8/); assert.match(r.headers.get("cache-control"), /must-revalidate/);
  const s = await worker.fetch(new Request("https://hi-ob.com/video/"), env); assert.equal(s.status, 308); assert.equal(s.headers.get("location"), "https://hi-ob.com/video");
});
test("before the owner decides, the address says there is nothing", async () => { const r = await worker.fetch(new Request("https://hi-ob.com/video"), world({ published: false }).env); assert.equal(r.status, 404); assert.equal(r.headers.get("cache-control"), "no-store"); });
test("an order is kept once however many times it is sent", async () => { const w = world(); const o = order(); const all = await Promise.all(Array.from({ length: 10 }, () => w.post(o))); assert.ok(all.every((r) => r.status === 200 && r.body.id === o.id)); assert.equal(w.rows().length, 1); assert.equal(w.sent.length, 1); const [l] = w.rows(); assert.equal(l.source, "video-first"); assert.equal(l.phone, "010-1234-5678"); assert.match(l.inquiry, /shop\.kr/); });
test("ten different people are ten orders", async () => { const w = world(); for (let i = 0; i < 10; i++) assert.equal((await w.post(order({ reach: `010-1234-56${10 + i}` }))).status, 200); assert.equal(w.rows().length, 10); assert.equal(w.sent.length, 10); });
test("when it cannot be kept, it never says it was received", async () => { const w = world({ down: true }); const r = await w.post(order()); assert.equal(r.status, 503); assert.ok(!r.body.id); assert.match(r.body.error.say, /support@/); assert.equal(w.sent.length, 0); });
test("a failed letter does not lose the order and goes again later", async () => { let broken = true; const w = world({ tell: async () => { if (broken) throw new Error("mail"); } }); assert.equal((await w.post(order())).status, 200); assert.equal(w.sent.length, 0); assert.equal(w.rows().length, 1); broken = false; await w.cron(); assert.equal(w.sent.length, 1); await w.cron(); assert.equal(w.sent.length, 1, "같은 편지를 두 번 보내지 않는다"); });
test("without an address to write to, the order is still kept", async () => { const w = world(); delete w.env.OWNER_MAIL; assert.equal((await w.post(order())).status, 200); assert.equal(w.rows().length, 1); w.env.OWNER_MAIL = "o@hi-ob.com"; await w.cron(); assert.equal(w.sent.length, 1); });
test("mistakes, robots, other sites, big bodies and other methods", async () => {
  const w = world(); const bad = await w.post(order({ reach: "010-12" })); assert.equal(bad.status, 400); assert.equal(bad.body.error.field, "reach");
  assert.equal((await w.post(order({ site: "x" }))).status, 200); assert.equal((await w.post(order(), { origin: "https://evil.example" })).status, 403); assert.equal((await w.post("x".repeat(20000))).status, 413); assert.equal((await w.post(null, {}, "GET")).status, 405); assert.equal((await w.post("nope")).status, 400); assert.equal(w.rows().length, 0);
});
test("one person cannot fill the book, and a repeat of a kept order still answers", async () => { const w = world(); const first = order(); await w.post(first); for (let i = 0; i < 4; i++) await w.post(order()); assert.equal((await w.post(order())).status, 429); assert.equal((await w.post(first)).status, 200); assert.equal(w.rows().length, 5); });
test("answers are never cached and carry the safety headers", async () => { const r = await world().post(order()); assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("x-content-type-options"), "nosniff"); });
