// 시험용 서버: 진짜 워커, 진짜 Rust, 메모리 SQLite. 바깥으로 나가지 않는다.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import worker from "./worker.mjs";
const mime = { ".html": "text/html", ".js": "application/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".m4a": "audio/mp4", ".ico": "image/x-icon", ".json": "application/json", ".vtt": "text/vtt", ".css": "text/css" };
// 워커는 자기 것이 아닌 주소를 진짜 옛 사이트로 넘긴다. 시험에서는 넘기지 않는다.
const OURS = /^\/($|erp\/?$|first(\/|\/ask)?$|studio\/?$|lines$|favicon\.ico$|site\/)/;
const answer = (request, env) => (new URL(request.url).hostname === "tags.hi-ob.com" || OURS.test(new URL(request.url).pathname) ? worker.fetch(request, env, { waitUntil: (p) => { p?.catch?.(() => {}); } }) : new Response("old site", { status: 404 }));
export async function start(port = 0) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE leads (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,company TEXT,inquiry TEXT,status TEXT,source TEXT,source_id TEXT UNIQUE,metadata TEXT,ad_source TEXT,created_at DATETIME DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME); CREATE TABLE acts (day TEXT, event TEXT, product TEXT, path TEXT, campaign TEXT, ad TEXT, n INTEGER, told INTEGER, PRIMARY KEY (day,event,product,path,campaign,ad));");
  db.exec(await readFile(new URL("../db/migrations/0004_home_days.sql", import.meta.url), "utf8"));
  const state = { down: false, asked: [], says: null };
  const kept = new Map();
  const go = (sql, args) => ({ bind: (...a) => go(sql, a), run: async () => { if (state.down) throw new Error("down"); return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; }, first: async () => { if (state.down) throw new Error("down"); return db.prepare(sql).get(...args) ?? null; }, all: async () => ({ results: db.prepare(sql).all(...args) }) });
  const env = { AI: { run: async (model, q) => { state.asked.push(q); const a = await state.says?.(q); if (!a) throw new Error("no model here"); const words = JSON.stringify(a); if (!state.slow) return { response: words };
      // 진짜 모델처럼 조금씩 온다.
      return new ReadableStream({ async start(c) { for (const piece of words.split(/(?<=\})/)) { await new Promise((ok) => setTimeout(ok, state.slow)); c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ response: piece })}\n\n`)); } c.close(); } }); } }, KEEP: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, a) => { kept.set(r.url, a); } }, DB: { prepare: (sql) => go(sql, []) }, ORDER: new WebAssembly.Module(await readFile(new URL("./video/order.wasm", import.meta.url))),
    ASSETS: { fetch: async (r) => { const p = decodeURIComponent(new URL(r.url).pathname); if (p.includes("..")) return new Response("no", { status: 404 }); try { return new Response(await readFile(new URL(`./dist-draft${p}`, import.meta.url)), { headers: { "content-type": mime[extname(p)] || "application/octet-stream" } }); } catch { return new Response("no", { status: 404 }); } } } };
  const server = createServer(async (q, s) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    const r = await answer(new Request(`http://${q.headers.host}${q.url}`, { method: q.method, headers: q.headers, body: ["GET", "HEAD"].includes(q.method) ? undefined : Buffer.concat(chunks) }), env);
    s.writeHead(r.status, Object.fromEntries(r.headers)); for await (const part of r.body ?? []) s.write(part); s.end();
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  const handle = (request) => answer(request, env);
  return { handle, origin: `http://127.0.0.1:${server.address().port}`, rows: () => db.prepare("SELECT * FROM leads").all(), days: () => Object.fromEntries(db.prepare("SELECT what, n FROM home_days").all().map((r) => [r.what, r.n])), state, close: () => { server.closeAllConnections(); server.close(); } };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log((await start(Number(process.env.PORT) || 8811)).origin);
