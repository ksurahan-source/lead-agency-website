// 접수의 입출력만 맡는다. 받을지 말지, 무슨 말을 할지는 Rust(video/src/order.rs)가 정한다.
const BODY_MOST = 8000;
const SOURCE = "video-first";
const DOWN = "지금은 접수를 받지 못했어요. support@hi-ob.com으로 제품 주소를 보내 주세요.";
let held;
function judge(module, question) {
  if (held?.module !== module) held = { module, wasm: new WebAssembly.Instance(module, {}).exports };
  const { wasm } = held;
  const input = new TextEncoder().encode(JSON.stringify(question));
  const at = wasm.room(input.length);
  new Uint8Array(wasm.memory.buffer, at, input.length).set(input);
  const packed = BigInt.asUintN(64, wasm.ask(at, input.length));
  const ptr = Number(packed >> 32n), size = Number(packed & 0xffffffffn);
  const answer = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, ptr, size));
  wasm.done(ptr, size);
  return JSON.parse(answer);
}
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

// 보내기 전에 맡았다고 적어 두 번 가지 않게 하고, 실패하면 풀어 준다.
async function tell(env, row) {
  if (!env.TELL || !env.OWNER_MAIL || !env.ORDER_FROM) return;
  const claim = await env.DB.prepare("UPDATE leads SET metadata='telling', updated_at=datetime('now') WHERE source_id=? AND (metadata IS NULL OR (metadata='telling' AND updated_at<datetime('now','-10 minutes')))").bind(row.id).run();
  if (!claim.meta.changes) return;
  try {
    await env.TELL(env.ORDER_FROM, env.OWNER_MAIL, judge(env.ORDER, { op: "letter", from: env.ORDER_FROM, to: env.OWNER_MAIL, row }).raw);
    await env.DB.prepare("UPDATE leads SET metadata='told' WHERE source_id=?").bind(row.id).run();
  } catch (error) {
    console.error("[video order] letter failed", row.id, String(error));
    await env.DB.prepare("UPDATE leads SET metadata=NULL WHERE source_id=?").bind(row.id).run();
  }
}
export async function takeOrder(request, env, ctx) {
  const body = await request.text();
  if (body.length > BODY_MOST) return reply(413, { error: { field: "", say: DOWN } });
  const read = judge(env.ORDER, { op: "read", origin: request.headers.get("origin") || "", host: new URL(request.url).host, body });
  if (!read.row) return reply(read.status, read.error ? { error: read.error } : { id: "" });
  const { row } = read;
  try {
    if (!(await env.DB.prepare("SELECT 1 FROM leads WHERE source_id=?").bind(row.id).first())) {
      const { hour } = await env.DB.prepare("SELECT count(*) hour FROM leads WHERE source=? AND created_at>datetime('now','-1 hour')").bind(SOURCE).first();
      const { same } = await env.DB.prepare("SELECT count(*) same FROM leads WHERE source=? AND phone=? AND email=? AND created_at>datetime('now','-1 day')").bind(SOURCE, row.phone, row.email).first();
      const gate = judge(env.ORDER, { op: "admit", hour, same });
      if (!gate.ok) return reply(gate.status, { error: gate.error });
      await env.DB.prepare("INSERT OR IGNORE INTO leads (id,name,email,phone,company,inquiry,status,source,source_id,created_at) VALUES (?,?,?,?,'',?,'new',?,?,datetime('now'))")
        .bind(row.id, "(첫 편 접수)", row.email, row.phone, `제품: ${row.product}`, SOURCE, row.id).run();
    }
  } catch (error) {
    console.error("[video order] not kept", String(error));
    return reply(503, { error: { field: "", say: DOWN } });
  }
  ctx?.waitUntil(tell(env, row));
  return reply(200, { id: row.id });
}
// 못 보낸 편지를 다시 보낸다.
export async function tellAgain(env) {
  const { results } = await env.DB.prepare("SELECT source_id id, phone, email, inquiry FROM leads WHERE source=? AND (metadata IS NULL OR metadata='telling') AND created_at>datetime('now','-7 days') LIMIT 20").bind(SOURCE).all();
  for (const r of results) await tell(env, { id: r.id, phone: r.phone, email: r.email, product: r.inquiry.replace(/^제품: /, "") });
}
