// 접수의 입출력만 맡는다. 받을지 말지, 무슨 말을 할지는 Rust(video/src/order.rs)가 정한다.
const BODY_MOST = 16000;
const SOURCE = "first-video";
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
const open = async (env) => (await env.ASSETS.fetch(new Request("https://hi-ob.com/first.html", { method: "HEAD" }))).ok;
// 너무 큰 글은 끝까지 읽지 않는다.
async function bodyOf(request) {
  if (Number(request.headers.get("content-length")) > BODY_MOST) return null;
  const parts = [];
  let size = 0;
  for await (const part of request.body ?? []) { size += part.length; if (size > BODY_MOST) return null; parts.push(part); }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
// 맡았다고 먼저 적어 두 번 가지 않게 한다. 못 보냈을 때만 풀어 준다.
async function tell(env, id) {
  if (!env.TELL || !env.OWNER_MAIL || !env.ORDER_FROM) return console.error("[first order] no letter: mail is not set", id);
  const claim = await env.DB.prepare("UPDATE leads SET metadata='telling', updated_at=datetime('now') WHERE id=? AND source=? AND metadata IS NULL").bind(id, SOURCE).run();
  if (!claim.meta.changes) return;
  const row = await env.DB.prepare("SELECT id, phone, email, inquiry FROM leads WHERE id=?").bind(id).first();
  try {
    const { raw } = judge(env.ORDER, { op: "letter", from: env.ORDER_FROM, to: env.OWNER_MAIL, row });
    if (!raw) throw new Error("the letter could not be written");
    await env.TELL(env.ORDER_FROM, env.OWNER_MAIL, raw);
  } catch (error) {
    console.error("[first order] letter failed", id, String(error));
    await env.DB.prepare("UPDATE leads SET metadata=NULL WHERE id=? AND metadata='telling'").bind(id).run();
    return;
  }
  try {
    await env.DB.prepare("UPDATE leads SET metadata='told' WHERE id=? AND metadata='telling'").bind(id).run();
  } catch (error) {
    console.error("[first order] sent but not marked", id, String(error));
  }
}
export async function takeOrder(request, env, ctx) {
  if (!(await open(env))) return reply(404, { error: { field: "", say: "" } });
  const refused = (status) => reply(status, { error: judge(env.ORDER, { op: "admit" }).error });
  if (env.GATE && !(await env.GATE.limit({ key: request.headers.get("cf-connecting-ip") || "?" })).success) return refused(429);
  const body = await bodyOf(request);
  if (body === null) return refused(413);
  const { row, status, error } = judge(env.ORDER, { op: "read", origin: request.headers.get("origin") || "", host: new URL(request.url).host, body });
  if (!row) return reply(status, { error });
  const inquiry = [`제품: ${row.product}`, row.note && `남긴 말: ${row.note}`, row.odd && "기계일 수 있음"].filter(Boolean).join("\n");
  const done = () => reply(200, { id: row.id, reach: [row.phone, row.email].filter(Boolean).join(", ") });
  try {
    const old = await env.DB.prepare("SELECT phone, email, inquiry FROM leads WHERE id=? AND source=?").bind(row.id, SOURCE).first();
    if (old) {
      if (old.phone === row.phone && old.email === row.email && old.inquiry === inquiry) return done();
      await env.DB.prepare("UPDATE leads SET phone=?, email=?, inquiry=?, metadata=NULL WHERE id=? AND source=?").bind(row.phone, row.email, inquiry, row.id, SOURCE).run();
    } else {
      const { hour } = await env.DB.prepare("SELECT count(*) hour FROM leads WHERE source=? AND created_at>datetime('now','-1 hour')").bind(SOURCE).first();
      const { same } = await env.DB.prepare("SELECT count(*) same FROM leads WHERE source=? AND phone=? AND email=? AND created_at>datetime('now','-1 day')").bind(SOURCE, row.phone, row.email).first();
      const gate = judge(env.ORDER, { op: "admit", hour, same });
      if (!gate.ok) return reply(gate.status, { error: gate.error });
      // 몰릴 때는 편지를 아끼고 목록에만 남긴다. 세면서 함께 넣어 동시에 와도 한도를 넘지 않는다.
      const put = await env.DB.prepare("INSERT OR IGNORE INTO leads (id,name,email,phone,company,inquiry,status,source,metadata,created_at) SELECT ?,'(첫 편 접수)',?,?,'',?,'new',?,?,datetime('now') WHERE (SELECT count(*) FROM leads WHERE source=? AND phone=? AND email=? AND created_at>datetime('now','-1 day')) < 5")
        .bind(row.id, row.email, row.phone, inquiry, SOURCE, gate.odd ? "flood" : null, SOURCE, row.phone, row.email).run();
      if (!put.meta.changes && !(await env.DB.prepare("SELECT 1 FROM leads WHERE id=? AND source=?").bind(row.id, SOURCE).first())) return refused(429);
    }
  } catch (problem) {
    console.error("[first order] not kept", String(problem));
    return refused(503);
  }
  ctx?.waitUntil(tell(env, row.id));
  return done();
}
// 10분마다: 못 보낸 편지를 다시 보내고, 페이지에 적은 기간이 지난 연락처를 지운다.
export async function tidy(env) {
  if (!(await open(env))) return;
  // 보내다가 서버가 꺼진 편지는 한 시간 뒤 다시 보낸다. 잃는 것보다 한 번 더 가는 편이 낫다.
  await env.DB.prepare("UPDATE leads SET metadata=NULL WHERE source=? AND metadata='telling' AND updated_at<datetime('now','-1 hour')").bind(SOURCE).run();
  const { results } = await env.DB.prepare("SELECT id FROM leads WHERE source=? AND metadata IS NULL ORDER BY created_at LIMIT 20").bind(SOURCE).all();
  for (const { id } of results) await tell(env, id);
  await env.DB.prepare("UPDATE leads SET phone='', email='', inquiry='', metadata='erased' WHERE source=? AND phone||email<>'' AND created_at<datetime('now', ?)").bind(SOURCE, `-${judge(env.ORDER, { op: "keep" }).months} months`).run();
}
