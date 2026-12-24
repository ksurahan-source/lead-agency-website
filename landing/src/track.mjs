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
const keep = (name, value, days) => { document.cookie = `${name}=${value}; Domain=.${SITE}; Path=/; Max-Age=${days * 86400}; SameSite=Lax; Secure`; };
let answer = null, waiting = [], done = new Set(), seconds = 0, at = "", frame = null, ready = false, outbox = [], tails = "";

function remembered() {
  const said = jar(RULES.cookie.name);
  if (said === "yes" || said === "no") return said;
  // /first가 먼저 쓰던 자리에 남은 답을 옮겨 온다.
  try { const old = localStorage.getItem(RULES.cookie.name); localStorage.removeItem(RULES.cookie.name); if (old === "yes" || old === "no") { keep(RULES.cookie.name, old, RULES.cookie.days); return old; } } catch { /* 저장이 막힌 브라우저 */ }
  return null;
}
// 어느 광고를 눌러 왔는지. 바로 앞 페이지가 우리 페이지면 그 주소에서도 찾는다. 동의하기 전에는 저장하지 않는다.
function adTails() {
  for (const address of [location.href, document.referrer]) {
    let url; try { url = new URL(address); } catch { continue; }
    if (url.hostname !== SITE && !url.hostname.endsWith(`.${SITE}`)) continue;
    const found = new URL(clean(url.href)).searchParams; found.delete("plan");
    if ([...found].length) return found.toString().slice(0, 600);
  }
  return "";
}
function numbers() {
  const ad = new URLSearchParams(tails), click = ad.get("fbclid");
  if (click && !jar("_fbc")?.endsWith(`.${click}`)) keep("_fbc", `fb.1.${Date.now()}.${click}`, 90);
  if (!jar("_fbp")) keep("_fbp", `fb.1.${Date.now()}.${Math.floor(Math.random() * 1e10)}`, 90);
  if (!jar(RULES.visitor)) keep(RULES.visitor, uid(), YEAR);
  if (tails && decodeURIComponent(jar(RULES.source) ?? "") !== tails) keep(RULES.source, encodeURIComponent(tails), 90);
  return { fbp: jar("_fbp"), fbc: jar("_fbc"), visitor: jar(RULES.visitor) };
}

function openFrame() {
  if (frame) return;
  const page = new URL(clean(location.href));
  for (const [k, v] of new URLSearchParams(tails)) if (!page.searchParams.has(k)) page.searchParams.set(k, v);
  frame = document.createElement("iframe");
  Object.assign(frame, { title: "광고 측정", tabIndex: -1, referrerPolicy: "no-referrer" });
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
  frame.src = `${HOME}/site/tags.html#${encodeURIComponent(JSON.stringify({ page: page.href, title: document.title, from: clean(document.referrer), visitor: numbers().visitor }))}`;
  document.body.append(frame);
}
function closeFrame() { frame?.remove(); frame = null; ready = false; outbox = []; }
addEventListener("message", (e) => {
  if (!frame || e.source !== frame.contentWindow || e.origin !== HOME || e.data !== "hiob-tags-ready") return;
  ready = true; outbox.splice(0).forEach((m) => frame.contentWindow.postMessage(m, HOME));
});
const toTags = (m) => { if (ready) frame.contentWindow.postMessage(m, HOME); else outbox.push(m); };
const toServer = (body) => fetch(`${location.hostname === SITE ? "" : HOME}/api/track-view`, {
  method: "POST", mode: location.hostname === SITE ? "same-origin" : "no-cors", credentials: "include", keepalive: true, headers: { "content-type": "text/plain" }, body: JSON.stringify(body),
}).catch(() => {});

function tell({ key, id, product, page, more }) {
  const a = act[key], { fbp, fbc, visitor } = numbers(), name = more?.kind ? `${product}:${more.kind}` : product;
  const first = !a.group || !done.has(`meta ${a.group}`);
  if (a.group) done.add(`meta ${a.group}`);
  openFrame();
  const show = () => toTags({ key, id, name, product, more, meta: first });
  if (!a.server) return show();
  const sent = toServer({ eventSourceUrl: page, eventId: id, eventName: a.meta, contentName: name, fbp, fbc, visitor, campaign: new URLSearchParams(tails).get("utm_campaign") ?? undefined });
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
function forget() {
  for (const c of document.cookie.split("; ")) { const name = c.split("=")[0]; if (/^(_fb[pc]|_ga.*|_gid|_gcl.*|FPID|FPLC)$/.test(name) || name === RULES.source || name === RULES.visitor) for (const d of [`; Domain=.${SITE}`, ""]) document.cookie = `${name}=; Max-Age=0; Path=/${d}`; }
}
// 다른 탭에서 답을 바꿨을 수 있다. 보내기 직전과, 돌아온 페이지에서 다시 본다.
function look() {
  const said = remembered();
  if (said === answer || !said) return;
  answer = said; hush();
  if (said === "no") { waiting = []; closeFrame(); forget(); } else if (here() && !refused) waiting.splice(0).forEach(tell);
}
function say(next) {
  answer = next;
  keep(RULES.cookie.name, next, RULES.cookie.days);
  if (next === "yes") { if (here()) waiting.splice(0).forEach(tell); }
  else { waiting = []; closeFrame(); forget(); }
}
function arrive() {
  const now = location.pathname;
  if (now === at) return;
  at = now; done = new Set(); seconds = 0; waiting = waiting.filter((w) => act[w.key].goal);
  closeFrame();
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
  // Studio와 ERP로 넘어가면 앞 주소가 가려진다. 광고 꼬리를 링크에 이어 붙인다.
  if (tails && link.hostname !== location.hostname && place(link.hostname, link.pathname)) { const to = new URL(href); for (const [k, v] of new URLSearchParams(tails)) if (!to.searchParams.has(k)) to.searchParams.set(k, v); link.href = to.href; }
}, true);
document.addEventListener("input", (e) => { if (e.target.closest?.("form") && e.target.matches("input:not([type=search]):not([type=checkbox]):not([type=radio]),textarea")) did("begin"); }, true);
document.addEventListener("click", (e) => { const from = e.target.closest?.("[data-cookie-settings]"); if (from) { e.preventDefault(); if (here()) ask(say, from); } });

// 접수를 마친 페이지가 접수 번호로 부른다. 연락처는 서버가 목록에서 찾는다.
window.hiobTrack = { lead: ({ id }) => did("lead", undefined, { id }), applied: () => did("applied") };
document.dispatchEvent(new Event("hiob-track"));
answer = remembered();
arrive();
