// 첫마디 쓰기의 입출력만 맡는다. 무엇을 읽고 무엇을 보여 줄지는 Rust(video/src/lines.rs)가 정한다.
// 손님이 적은 주소와 말은 저장하지 않는다. 같은 물음의 답만 하루 동안 두었다가 다시 쓴다.
import { judge, bodyOf } from "./video-order.mjs";
// 첫 모델이 답하지 못하면 두 번째에게 한 번 더 묻는다. 무엇을 보여 줄지는 같은 규칙이 정한다.
const MODEL = "@cf/deepseek-ai/deepseek-v4.1-flash-1214", SPARE = "@cf/openai/gpt-oss-120b";
const PAGE_MOST = 500_000, PAGE_WAIT = 6000, MODEL_WAIT = 14_000, TURNS = 4;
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
    const named = (type.match(/charset=["']?([\w-]+)/i) || top.match(/<meta[^>]+charset=["']?([\w-]+)/i))?.[1] || "utf-8";
    const name = /^(ms949|cp949|uhc|x-windows-949|ksc5601)$/i.test(named) ? "euc-kr" : named;
    try { return new TextDecoder(name).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
  }
  return "";
}
/** 모델이 쓰는 글을 오는 대로 넘겨준다. 끝까지 온 글을 돌려준다. */
async function modelSays(env, facts, turn, heard = () => {}, model = MODEL) {
  const ask = judge(env.ORDER, { op: "lines_prompt", facts, turn });
  let timer, reader;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("the model is late")), env.LINES_WAIT || MODEL_WAIT); });
  const listen = async () => {
    const r = await env.AI.run(model, { ...ask, stream: true, ...(model === MODEL ? { chat_template_kwargs: { thinking: false, enable_thinking: false } } : { reasoning_effort: "low", max_tokens: 2000 }) });
    if (!(r instanceof ReadableStream)) return r?.response ?? "";
    reader = r.pipeThrough(new TextDecoderStream()).getReader();
    let left = "", said = "";
    for (;;) {
      const { done, value } = await reader.read();
      const rows = (left + (value ?? "")).split("\n");
      left = done ? "" : rows.pop();
      const before = said;
      for (const row of rows) {
        if (!row.startsWith("data:") || row.includes("[DONE]")) continue;
        const piece = JSON.parse(row.slice(5));
        said += piece.response ?? piece.choices?.[0]?.delta?.content ?? "";
      }
      if (said.includes("}", before.length)) heard(said);
      if (done) return said;
    }
  };
  try { return await Promise.race([listen(), late]); } finally { clearTimeout(timer); reader?.cancel().catch(() => {}); }
}
/** 하루 횟수를 하나 쓰고, 넘었으면 할 말을 돌려준다. 셀 수 없으면 돈이 드는 일을 하지 않는다. */
async function admit(env, what) {
  try {
    const gate = judge(env.ORDER, { op: "lines_admit", what, today: (await count(env, what)).n - 1 });
    return gate.ok ? null : gate;
  } catch (problem) { console.error("[first lines] counter is broken", String(problem)); return { status: 503, error: LATER }; }
}
async function write(env, asked, tell) {
  let { facts } = asked;
  if (asked.url) {
    const tired = await admit(env, "looked");
    if (tired) return tired;
    // 왜 못 읽었는지만 남긴다. 주소는 적지 않는다.
    const html = await pageAt(asked.url, (url) => judge(env.ORDER, { op: "lines_hop", url }).ok).catch((problem) => { console.warn("[first lines] a page was not read", problem.name); return ""; });
    const found = judge(env.ORDER, { op: "lines_facts", html, words: asked.words, url: asked.url });
    if (found.error) return found;
    ({ facts } = found);
    if (found.title) tell({ read: found.title });
    // 읽을 수 없던 주소는 모두의 하루 횟수를 쓰지 않는다.
    const full = await admit(env, "asked");
    if (full) return full;
  }
  const told = new Map();
  const heard = (raw) => { for (const line of judge(env.ORDER, { op: "lines_part", facts, raw }).lines) if (!told.has(line.i)) { told.set(line.i, line); tell({ line }); } };
  // 한 번 보여 드린 말은 거두거나 바꾸지 않는다. 모자란 것만 한 번 더 묻는다.
  const spoke = (model) => modelSays(env, facts, asked.turn, heard, model).catch((problem) => { console.error("[first lines] the model failed", String(problem)); return ""; });
  const shown = () => [...told.values()];
  const raw = await spoke(MODEL), first = judge(env.ORDER, { op: "lines_judge", facts, raw, told: shown() });
  if (!first.again) return first;
  const more = await spoke(raw ? MODEL : SPARE);
  if (!raw && !more && told.size < 2) throw new Error("no model answered");
  return judge(env.ORDER, { op: "lines_judge", facts, raw, more, told: shown(), last: true });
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
  const full = asked.url ? null : await admit(env, "asked");
  if (full) return say(full.status, full.error);
  const { readable, writable } = new TransformStream(), out = writable.getWriter(), text = new TextEncoder();
  const tell = (line) => out.write(text.encode(`${JSON.stringify(line)}\n`)).catch(() => {});
  ctx.waitUntil((async () => {
    let answer;
    try { answer = await write(env, asked, tell); } catch (problem) { console.error("[first lines] failed", String(problem)); answer = { error: LATER }; }
    const { status: _, ...shown } = answer;
    await tell(shown); await out.close().catch(() => {});
    if (shown.error) return count(env, `no-${shown.error.code}`).catch(() => {});
    // 모자란 답은 두지 않는다. 다음에 물으면 새로 쓴다.
    if (shown.lines.length === 3) await keep?.put(key, new Response(`${JSON.stringify(shown)}\n`, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "public, max-age=86400" } })).catch(() => {});
    await count(env, "made").catch(() => {});
  })());
  return new Response(readable, { headers: head("application/x-ndjson") });
}
