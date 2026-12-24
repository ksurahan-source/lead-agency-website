// 첫마디 쓰기의 입출력만 맡는다. 무엇을 읽고 무엇을 보여 줄지는 Rust(video/src/lines.rs)가 정한다.
// 손님이 적은 주소와 말은 저장하지 않는다. 같은 물음의 답만 하루 동안 두었다가 다시 쓴다.
import { judge, bodyOf } from "./video-order.mjs";
const MODEL = "@cf/deepseek-ai/deepseek-v4.1-flash-1214";
const PAGE_MOST = 1_000_000, PAGE_WAIT = 6000, MODEL_WAIT = 20_000, TURNS = 4;
const LATER = { code: "later", say: "지금은 쓰지 못했어요. 적으신 말은 그대로 있으니 잠시 뒤 다시 눌러 주세요." };
const SLOW = { code: "slow", say: "조금 빨라요. 1분 뒤에 다시 눌러 주세요." };
const head = (type) => ({ "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
const say = (status, error) => new Response(JSON.stringify({ error }), { status, headers: head("application/json") });
/** 하루 단위로 몇 번인지만 센다. 누가 무엇을 적었는지는 남기지 않는다. */
export const count = (env, what) => env.DB.prepare("INSERT INTO home_days(day,what,n) VALUES(date('now','+9 hours'),?1,1) ON CONFLICT(day,what) DO UPDATE SET n=n+1 RETURNING n").bind(what).first();

async function bytesOf(response) {
  const parts = []; let size = 0;
  for await (const part of response.body ?? []) { const room = PAGE_MOST - size; parts.push(part.subarray(0, room)); size += part.length; if (size >= PAGE_MOST) break; }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
/** 페이지의 글을 가져온다. 못 읽으면 빈 글. 옮겨 가는 주소마다 열어도 되는 곳인지 다시 묻는다. */
export async function pageAt(address, allowed) {
  const signal = AbortSignal.timeout(PAGE_WAIT);
  for (let turn = 0; turn <= TURNS; turn += 1) {
    const r = await fetch(address, { redirect: "manual", signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; hiob-first-line/1.0; +https://hi-ob.com)", Accept: "text/html", "Accept-Language": "ko" } });
    const next = r.status >= 300 && r.status < 400 && r.headers.get("location");
    if (next) { address = new URL(next, address).href; if (!allowed(address)) return ""; continue; }
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !/html/i.test(type)) return "";
    const bytes = await bytesOf(r), top = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
    const name = (type.match(/charset=["']?([\w-]+)/i) || top.match(/charset=["']?([\w-]+)/i))?.[1] || "utf-8";
    try { return new TextDecoder(name).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
  }
  return "";
}
async function modelSays(env, facts) {
  const ask = judge(env.ORDER, { op: "lines_prompt", facts });
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("the model is late")), env.LINES_WAIT || MODEL_WAIT); });
  try {
    const r = await Promise.race([env.AI.run(MODEL, { ...ask, chat_template_kwargs: { thinking: false, enable_thinking: false } }), late]);
    const said = r?.response ?? r?.choices?.[0]?.message?.content ?? "";
    return typeof said === "string" ? said : JSON.stringify(said);
  } finally { clearTimeout(timer); }
}
async function write(env, asked, tell) {
  let { facts } = asked;
  if (asked.url) {
    const html = await pageAt(asked.url, (url) => judge(env.ORDER, { op: "lines_hop", url }).ok).catch(() => "");
    const found = judge(env.ORDER, { op: "lines_facts", html, words: asked.words });
    if (found.error) return found;
    ({ facts } = found);
    if (found.title) tell({ read: found.title });
  }
  const raw = await modelSays(env, facts), first = judge(env.ORDER, { op: "lines_judge", facts, raw });
  if (!first.again) return first;
  return judge(env.ORDER, { op: "lines_judge", facts, raw, more: await modelSays(env, facts), last: true });
}
const hex = async (text) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function within(env, request) {
  try { return !env.LINES_GATE || (await env.LINES_GATE.limit({ key: request.headers.get("cf-connecting-ip") || "?" })).success; } catch (problem) { console.error("[first lines] gate is broken", String(problem)); return true; }
}
export async function takeLines(request, env, ctx) {
  const body = await bodyOf(request);
  const asked = judge(env.ORDER, { op: "lines_read", origin: request.headers.get("origin") || "", host: new URL(request.url).host, body: body ?? "" });
  if (asked.error) return say(asked.status, asked.error);
  if (!(await within(env, request))) return say(429, SLOW);
  const keep = env.KEEP ?? globalThis.caches?.default, key = new Request(`https://hi-ob.com/lines/${await hex(JSON.stringify([MODEL, asked]))}`);
  const kept = await keep?.match(key).catch(() => null);
  if (kept) return new Response(kept.body, { headers: head("application/x-ndjson") });
  try {
    const gate = judge(env.ORDER, { op: "lines_admit", today: (await count(env, "asked")).n - 1 });
    if (!gate.ok) return say(gate.status, gate.error);
  } catch (problem) { console.error("[first lines] counter is broken", String(problem)); return say(503, LATER); }
  const { readable, writable } = new TransformStream(), out = writable.getWriter(), text = new TextEncoder();
  const tell = (line) => out.write(text.encode(`${JSON.stringify(line)}\n`)).catch(() => {});
  ctx.waitUntil((async () => {
    let answer;
    try { answer = await write(env, asked, tell); } catch (problem) { console.error("[first lines] failed", String(problem)); answer = { error: LATER }; }
    const { status: _, ...shown } = answer;
    await tell(shown); await out.close().catch(() => {});
    if (shown.error) return count(env, `no-${shown.error.code}`).catch(() => {});
    await keep?.put(key, new Response(`${JSON.stringify(shown)}\n`, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "public, max-age=86400" } })).catch(() => {});
    await count(env, "made").catch(() => {});
  })());
  return new Response(readable, { headers: head("application/x-ndjson") });
}
