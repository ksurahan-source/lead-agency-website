import { RULES, clean, place } from "./track-rules.mjs";
import { uid } from "./uid.mjs";
import { ask, hush } from "./track-ask.mjs";
// 모든 공개 페이지가 같이 쓰는 측정 파일. 무엇을 보낼지는 Rust 표가 정하고, 여기서는 듣고 전하기만 한다.
// Meta와 Google의 태그는 이 페이지에 싣지 않는다. 격리된 창(track-frame.mjs) 안에서만 돌아 칸, 주소, 화면을 볼 수 없다.
// 동의하기 전에는 아무것도 보내지 않는다. 그 사이의 행동은 이 페이지 안에만 두었다가, 동의하면 보낸다.
const SITE = RULES.cookie.domain, HOME = `https://${SITE}`, YEAR = 180;
const act = Object.fromEntries(RULES.acts.map((a) => [a.key, a]));
const refused = Boolean(navigator.globalPrivacyControl);
const here = () => place(location.hostname, location.pathname);
const jar = (name) => document.cookie.split("; ").find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const read = (name) => { try { return decodeURIComponent(jar(name) ?? ""); } catch { return ""; } };
const keep = (name, value, days) => { document.cookie = `${name}=${value}; Domain=.${SITE}; Path=/; Max-Age=${days * 86400}; SameSite=Lax; Secure`; };
let answer = null, waiting = [], done = new Set(), seconds = 0, told = 0, at = "", frame = null, tails = "";

const erase = (name) => { for (const d of [`; Domain=.${SITE}`, ""]) document.cookie = `${name}=; Max-Age=0; Path=/${d}`; };
function record(said) { keep(RULES.cookie.name, said, RULES.cookie.days); if (said === "no") keep(RULES.refused, 1, RULES.cookie.days); else erase(RULES.refused); }
function remembered() {
  if (jar(RULES.refused)) { if (jar(RULES.cookie.name) !== "no") record("no"); return "no"; }
  const said = jar(RULES.cookie.name);
  if (said === "yes" || said === "no") return said;
  // /first가 하루 먼저 쓰던 자리. 그 페이지에만 묻던 것이라 "안 함"만 옮기고, "동의"는 다시 묻는다.
  try { const old = localStorage.getItem(RULES.cookie.name); localStorage.removeItem(RULES.cookie.name); if (old === "no") { record("no"); return old; } } catch { /* 저장이 막힌 브라우저 */ }
  return null;
}
// 길면 뒤에서부터 통째로 뺀다. 누른 번호를 앞에 두고, 자르지 않는다.
function short(found) {
  const first = (k) => (RULES.clicks.includes(k) ? 0 : 1), out = new URLSearchParams();
  for (const [k, v] of [...found].sort((a, b) => first(a[0]) - first(b[0]))) { out.append(k, v); if (out.toString().length > 900) out.delete(k); }
  return out.toString();
}
// 어느 광고를 눌러 왔는지. 바로 앞 페이지가 우리 페이지면 그 주소에서도 찾는다. 동의하기 전에는 저장하지 않는다.
function adTails() {
  for (const address of [location.href, document.referrer]) {
    let url; try { url = new URL(address); } catch { continue; }
    if (url.hostname !== SITE && !url.hostname.endsWith(`.${SITE}`)) continue;
    const found = new URL(clean(url.href)).searchParams; found.delete("plan");
    if ([...found].length) return short(found);
  }
  return answer === "yes" ? read(RULES.source) : "";
}
function numbers() {
  const ad = new URLSearchParams(tails), click = ad.get("fbclid");
  if (click && !jar("_fbc")?.endsWith(`.${click}`)) keep("_fbc", `fb.1.${Date.now()}.${click}`, 90);
  if (!jar("_fbp")) keep("_fbp", `fb.1.${Date.now()}.${Math.floor(Math.random() * 1e10)}`, 90);
  if (!jar(RULES.visitor)) keep(RULES.visitor, uid(), YEAR);
  if (tails && read(RULES.source) !== tails) keep(RULES.source, encodeURIComponent(tails), 90);
  return { fbp: jar("_fbp"), fbc: jar("_fbc"), visitor: jar(RULES.visitor) };
}

// 어디서 왔는지. 우리가 재는 페이지가 아니면 어느 사이트인지만 남긴다. 작업 화면의 주소에는 고객의 이름이 있다.
function cameFrom() {
  let url; try { url = new URL(document.referrer); } catch { return ""; }
  return place(url.hostname, url.pathname) ? clean(url.href) : `${url.origin}/`;
}
function openFrame() {
  if (frame) return;
  const page = new URL(clean(location.href)), box = document.createElement("iframe"), mine = { box, ready: false, wait: [] };
  for (const [k, v] of new URLSearchParams(tails)) if (!page.searchParams.has(k)) page.searchParams.set(k, v);
  Object.assign(box, { title: "광고 측정", tabIndex: -1, referrerPolicy: "no-referrer" });
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  box.src = `${RULES.frame}/site/tags.html#${encodeURIComponent(JSON.stringify({ page: page.href, title: document.title, from: cameFrom(), visitor: numbers().visitor }))}`;
  frame = mine; frames.add(mine);
  document.body.append(box);
}
const frames = new Set(), LINGER = 2500;
const drop = (f) => { f.box.remove(); frames.delete(f); };
// 다른 페이지로 옮기면 보내던 것을 마칠 만큼만 두었다가 없앤다. 새 행동은 받지 않는다.
function leaveFrame() { const old = frame; frame = null; if (old) setTimeout(drop, LINGER, old); }
// 동의를 거두면 바로 없앤다. 격리 창 안에 남은 광고 기록도 지우게 한다.
function endFrames() { frame = null; for (const f of frames) { send(f, "forget"); setTimeout(drop, 50, f); } }
const send = (f, m) => { if (f.ready) f.box.contentWindow?.postMessage(m, RULES.frame); else f.wait.push(m); };
addEventListener("message", (e) => {
  if (e.origin !== RULES.frame || e.data !== "hiob-tags-ready") return;
  for (const f of frames) if (e.source === f.box.contentWindow) { f.ready = true; f.wait.splice(0).forEach((m) => send(f, m)); }
});
const toServer = (body) => fetch(`${location.hostname === SITE ? "" : HOME}/api/track-view`, {
  method: "POST", mode: location.hostname === SITE ? "same-origin" : "no-cors", credentials: "include", keepalive: true, headers: { "content-type": "text/plain" }, body: JSON.stringify(body),
}).catch(() => {}).then(() => { if (answer === "no") { remembered(); forgetCookies(); } });

function tell({ key, id, product, page, more }) {
  const a = act[key], { fbp, fbc, visitor } = numbers(), ad = new URLSearchParams(tails), name = more?.kind ? `${product}:${more.kind}` : product;
  const first = !a.group || !done.has(`meta ${a.group}`);
  if (a.group) done.add(`meta ${a.group}`);
  openFrame();
  if (key === "lead") keep(RULES.orders, [...new Set([...(jar(RULES.orders)?.split(".") ?? []), id])].filter(Boolean).slice(-10).join("."), YEAR);
  // 접수를 알리는 사이 페이지를 옮겨도, 접수한 페이지의 창이 전한다.
  const mine = frame, spent = seconds - told; told = seconds;
  const show = () => send(mine, { key, id, name, product, more, meta: first, spent });
  if (!a.server) return show();
  const sent = toServer({ eventSourceUrl: page, eventId: id, eventName: a.meta, contentName: name, fbp, fbc, visitor, campaign: ad.get("utm_campaign") ?? undefined, ad: ad.get("utm_content") ?? undefined });
  // 접수는 연락처 해시가 있는 서버 쪽이 먼저 가게 한다. 오래 걸리면 기다리지 않는다.
  if (key === "lead") Promise.race([sent, new Promise((go) => setTimeout(go, 1500))]).then(show); else show();
}
function did(key, more, extra = {}) {
  const product = here();
  look();
  if (!product || refused || answer === "no") return;
  const once = `${key} ${more?.kind ?? more?.to ?? ""}`;
  if (key !== "lead" && done.has(once)) return;
  done.add(once);
  const it = { key, id: extra.id || uid(), product, page: clean(location.href), more };
  if (answer === "yes") tell(it); else waiting.push(it);
}
// 늦게 온 서버의 응답이 쿠키를 다시 적었을 수 있어, 보내던 것이 끝날 때마다 다시 지운다.
function forgetCookies() {
  for (const c of document.cookie.split("; ")) { const name = c.split("=")[0]; if (/^(_fb[pc]|_ga.*|_gid|_gcl.*|FPID|FPLC)$/.test(name) || [RULES.source, RULES.visitor, RULES.orders].includes(name)) erase(name); }
}
function forget() {
  // 동의한 채로 한 접수가 있으면, 그 접수의 나중 결제도 알리지 않게 한다.
  const orders = jar(RULES.orders)?.split(".").filter(Boolean);
  if (orders?.length) toServer({ eventName: "Withdraw", orders });
  forgetCookies();
}
// 다른 탭에서 답을 바꿨을 수 있다. 보내기 직전과, 돌아온 페이지에서 다시 본다.
function look() {
  const said = remembered();
  if (said === answer || !said) return;
  answer = said; hush();
  if (said === "no") { waiting = []; endFrames(); forget(); } else if (here() && !refused) waiting.splice(0).forEach(tell);
}
function say(next) {
  answer = next;
  record(next);
  if (next === "yes") { if (here()) { waiting.splice(0).forEach(tell); did("arrive"); } }
  else { waiting = []; done = new Set(); endFrames(); forget(); }
}
// 답을 바꿀 단추는 어느 페이지에나 있어야 한다. 바닥글에 없는 옛 페이지에는 맨 끝에 하나 둔다.
function button() {
  const mark = "[data-cookie-settings]"; document.querySelector(`body>${mark}[data-added]`)?.remove();
  if (!here() || document.querySelector(mark)) return;
  const b = document.createElement("button"); b.type = "button"; b.dataset.cookieSettings = b.dataset.added = "";
  b.textContent = location.pathname.split("/")[1] === "en" ? "Cookie settings" : "쿠키 설정";
  b.style.cssText = "display:block;width:100%;min-height:44px;border:0;background:#fff;color:#444;font:14px/1.5 sans-serif;text-decoration:underline;cursor:pointer"; if (innerWidth <= 768) b.style.marginBottom = "calc(80px + env(safe-area-inset-bottom))"; document.body.append(b);
}
function arrive() {
  const now = location.pathname;
  if (now === at) return;
  at = now; done = new Set(); seconds = told = 0; waiting = waiting.filter((w) => act[w.key].goal);
  leaveFrame(); setTimeout(button, 1200);
  // 로그인한 뒤의 화면: 창도 태그도 두지 않는다.
  if (!here()) { hush(); waiting = []; return; }
  tails = adTails() || tails;
  did("arrive");
  if (!refused && !answer) ask(say);
}
for (const name of ["pushState", "replaceState"]) { const was = history[name]; history[name] = function () { const out = was.apply(this, arguments); setTimeout(arrive); return out; }; }
addEventListener("popstate", () => setTimeout(arrive));
addEventListener("pageshow", look);
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });

addEventListener("scroll", () => { const e = document.documentElement, room = e.scrollHeight - innerHeight; if (room > innerHeight / 2 && (scrollY / room) * 100 >= RULES.half) did("half"); }, { passive: true });
setInterval(() => { if (!document.hidden && (seconds += 5) >= RULES.stay) did("stay"); }, 5000);
const heard = (e) => { const v = e.target; if (v instanceof HTMLVideoElement && !v.muted && !v.paused) did("watch"); };
for (const name of ["playing", "volumechange"]) document.addEventListener(name, heard, true);
document.addEventListener("click", (e) => {
  const link = e.target.closest?.("a[href],[data-track-start]");
  if (!link) return;
  const href = link.href || "", contact = RULES.contacts.find(([head]) => href.startsWith(head));
  if (contact) return did("contact", { kind: contact[1] });
  const goal = RULES.starts.find((s) => href === s || href.startsWith(`${s}?`) || href.startsWith(`${s}#`));
  if (goal || link.matches("[data-track-start]")) did("press", { to: goal ? new URL(goal).pathname : link.dataset.trackStart });
  // Studio와 ERP로 넘어가면 앞 주소가 가려지고, 답하기 전에는 저장하지 않는다. 광고 꼬리를 링크에 이어 붙인다.
  if (tails && !(link.hostname === location.hostname && link.pathname === location.pathname) && !refused && answer !== "no" && (link.hostname !== location.hostname || !answer) && place(link.hostname, link.pathname)) { const to = new URL(href); for (const [k, v] of new URLSearchParams(tails)) if (!to.searchParams.has(k)) to.searchParams.set(k, v); link.href = to.href; }
}, true);
document.addEventListener("input", (e) => { if (e.target.closest?.("form") && e.target.matches("input:not([type=search]):not([type=checkbox]):not([type=radio]),textarea")) did("begin"); }, true);
document.addEventListener("click", (e) => { const from = e.target.closest?.("[data-cookie-settings]"); if (from) { e.preventDefault(); if (here()) ask(say, from); } });

// 접수를 마친 페이지가 접수 번호로 부른다. 연락처는 서버가 목록에서 찾는다. 측정이 고장 나도 접수는 멈추지 않는다.
const safe = (work) => (given) => { try { work(given); } catch (error) { console.warn("[hiob-track]", String(error)); } };
window.hiobTrack = { lead: safe(({ id }) => did("lead", undefined, { id })), applied: safe(() => did("applied")) };
document.dispatchEvent(new Event("hiob-track"));
answer = remembered();
if (answer === "no") forgetCookies();
arrive();
