// 접수의 입출력만 맡는다. 받을지 말지, 무슨 말을 할지는 Rust(video/src/order.rs)가 정한다.
const BODY_MOST = 16000;
const SOURCE = "first-video";
let held;
export function judge(module, question) {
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
export async function bodyOf(request) {
  if (Number(request.headers.get("content-length")) > BODY_MOST) return null;
  const parts = [];
  let size = 0;
  for await (const part of request.body ?? []) { size += part.length; if (size > BODY_MOST) return null; parts.push(part); }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
// 맡았다고 먼저 적어 두 번 가지 않게 한다. 못 보냈을 때만 풀어 준다.
async function tell(env, id) {
  if (!env.TELL || !env.OWNER_MAIL || !env.ORDER_FROM) return console.error("[first order] no letter: mail is not set", id);
  // 맡은 표시에 번호를 붙인다. 그 사이 손님이 연락처를 고치면 표시가 지워져 새 편지가 다시 간다.
  const mine = `telling:${crypto.randomUUID()}`;
  const claim = await env.DB.prepare("UPDATE leads SET metadata=?, updated_at=datetime('now') WHERE id=? AND source=? AND metadata IS NULL").bind(mine, id, SOURCE).run();
  if (!claim.meta.changes) return;
  const row = await env.DB.prepare("SELECT id, phone, email, inquiry FROM leads WHERE id=?").bind(id).first();
  try {
    const { raw } = judge(env.ORDER, { op: "letter", from: env.ORDER_FROM, to: env.OWNER_MAIL, row });
    if (!raw) throw new Error("the letter could not be written");
    await env.TELL(env.ORDER_FROM, env.OWNER_MAIL, raw);
  } catch (error) {
    console.error("[first order] letter failed", id, String(error));
    await env.DB.prepare("UPDATE leads SET metadata=NULL WHERE id=? AND metadata=?").bind(id, mine).run();
    return;
  }
  try {
    await env.DB.prepare("UPDATE leads SET metadata='told' WHERE id=? AND metadata=?").bind(id, mine).run();
  } catch (error) {
    console.error("[first order] sent but not marked", id, String(error));
  }
}
export async function takeOrder(request, env, ctx) {
  try {
    return await take(request, env, ctx);
  } catch (problem) {
    console.error("[first order] failed", String(problem));
    return reply(503, { error: judge(env.ORDER, { op: "admit" }).error });
  }
}
// 제한 장치가 고장 났다고 손님을 돌려보내지는 않는다.
async function within(env, request) {
  try {
    return !env.GATE || (await env.GATE.limit({ key: request.headers.get("cf-connecting-ip") || "?" })).success;
  } catch (problem) {
    console.error("[first order] gate is broken", String(problem));
    return true;
  }
}
async function take(request, env, ctx) {
  if (!(await open(env))) return reply(404, { error: { field: "", say: "" } });
  const refused = (status) => reply(status, { error: judge(env.ORDER, { op: "admit" }).error });
  if (!(await within(env, request))) return refused(429);
  const body = await bodyOf(request);
  if (body === null) return refused(413);
  const { row, status, error } = judge(env.ORDER, { op: "read", origin: request.headers.get("origin") || "", host: new URL(request.url).host, body });
  if (!row) return reply(status, { error });
  const inquiry = [`제품: ${row.product}`, row.line && `고른 첫마디: ${row.line}`, row.note && `남긴 말: ${row.note}`, row.odd && "기계일 수 있음"].filter(Boolean).join("\n");
  const done = () => reply(200, { id: row.id, reach: [row.phone, row.email].filter(Boolean).join(", ") });
  try {
    // 이미 있으면 다른 내용일 때만 고쳐 적고, 고쳤으면 다시 알린다.
    const kept = async () => {
      const old = await env.DB.prepare("SELECT phone, email, inquiry FROM leads WHERE id=? AND source=?").bind(row.id, SOURCE).first();
      if (old && (old.phone !== row.phone || old.email !== row.email || old.inquiry !== inquiry)) await env.DB.prepare("UPDATE leads SET phone=?, email=?, inquiry=?, metadata=NULL WHERE id=? AND source=?").bind(row.phone, row.email, inquiry, row.id, SOURCE).run();
      return Boolean(old);
    };
    if (!(await kept())) {
      const { hour } = await env.DB.prepare("SELECT count(*) hour FROM leads WHERE source=? AND created_at>datetime('now','-1 hour')").bind(SOURCE).first();
      const { same } = await env.DB.prepare("SELECT count(*) same FROM leads WHERE source=? AND phone=? AND email=? AND created_at>datetime('now','-1 day')").bind(SOURCE, row.phone, row.email).first();
      const gate = judge(env.ORDER, { op: "admit", hour, same });
      if (!gate.ok) return reply(gate.status, { error: gate.error });
      // 몰릴 때는 편지를 아끼고 목록에만 남긴다. 세면서 함께 넣어 동시에 와도 한도를 넘지 않는다.
      const put = await env.DB.prepare("INSERT OR IGNORE INTO leads (id,name,email,phone,company,inquiry,status,source,metadata,created_at) SELECT ?,'(첫 편 접수)',?,?,'',?,'new',?,?,datetime('now') WHERE (SELECT count(*) FROM leads WHERE source=? AND phone=? AND email=? AND created_at>datetime('now','-1 day')) < 5")
        .bind(row.id, row.email, row.phone, inquiry, SOURCE, gate.odd ? "flood" : null, SOURCE, row.phone, row.email).run();
      if (!put.meta.changes && !(await kept())) return refused(429);
    }
  } catch (problem) {
    console.error("[first order] not kept", String(problem));
    return refused(503);
  }
  ctx?.waitUntil(tell(env, row.id));
  return done();
}
// 몰림이 끝나면 그동안 온 접수를 한 통으로 알린다.
async function tellFlood(env) {
  if (!env.TELL || !env.OWNER_MAIL || !env.ORDER_FROM) return;
  const { results: rows } = await env.DB.prepare("SELECT id, phone, email, inquiry FROM leads WHERE source=? AND metadata='flood' ORDER BY created_at LIMIT 200").bind(SOURCE).all();
  if (!rows.length) return;
  const { hour } = await env.DB.prepare("SELECT count(*) hour FROM leads WHERE source=? AND created_at>datetime('now','-1 hour')").bind(SOURCE).first();
  if (hour >= judge(env.ORDER, { op: "keep" }).flood) return;
  const { raw } = judge(env.ORDER, { op: "digest", from: env.ORDER_FROM, to: env.OWNER_MAIL, id: rows[0].id, rows });
  if (!raw) return console.error("[first order] the flood letter could not be written");
  try {
    await env.TELL(env.ORDER_FROM, env.OWNER_MAIL, raw);
  } catch (error) {
    return console.error("[first order] flood letter failed", String(error));
  }
  for (const { id } of rows) await env.DB.prepare("UPDATE leads SET metadata='told' WHERE id=? AND metadata='flood'").bind(id).run();
}
// 10분마다: 못 보낸 편지를 다시 보내고, 페이지에 적은 기간이 지난 연락처를 지운다.
// 페이지를 내려도 계속한다. 지우겠다는 약속은 남아 있다.
export async function tidy(env) {
  // 보내다가 서버가 꺼진 편지는 한 시간 뒤 다시 보낸다. 잃는 것보다 한 번 더 가는 편이 낫다.
  await env.DB.prepare("UPDATE leads SET metadata=NULL WHERE source=? AND metadata LIKE 'telling%' AND updated_at<datetime('now','-1 hour')").bind(SOURCE).run();
  const { results } = await env.DB.prepare("SELECT id FROM leads WHERE source=? AND metadata IS NULL ORDER BY created_at LIMIT 20").bind(SOURCE).all();
  for (const { id } of results) await tell(env, id);
  await tellFlood(env);
  await env.DB.prepare("UPDATE leads SET phone='', email='', inquiry='', metadata='erased' WHERE source=? AND phone||email<>'' AND created_at<datetime('now', ?)").bind(SOURCE, `-${judge(env.ORDER, { op: "keep" }).months} months`).run();
  // 광고 번호와 날짜별 숫자도 1년만 둔다. 여기가 고장 나도 위의 연락처는 이미 지워졌다.
  try {
    await env.DB.prepare("UPDATE leads SET ad_source=NULL WHERE ad_source IS NOT NULL AND created_at<datetime('now','-12 months')").run();
    await env.DB.prepare("DELETE FROM acts WHERE day<date('now','-12 months')").run();
  } catch (error) {
    console.error("[ad numbers] not erased", String(error));
  }
}
