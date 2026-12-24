import { RULES, clean, place } from "./track-rules.mjs";
import { uid } from "./uid.mjs";
import { ask } from "./track-ask.mjs";
// 모든 공개 페이지가 같이 쓰는 측정 파일. 무엇을 보낼지는 Rust 표가 정하고, 여기서는 듣고 전하기만 한다.
// 동의하기 전에는 아무것도 싣지도 보내지도 않는다. 그 사이의 행동은 이 페이지 안에만 두었다가, 동의하면 보낸다.
const SITE = RULES.cookie.domain, PIXEL = "1715625702927911", GTM = "GTM-P74PV945", GA = "G-ZSRNLEWD1F";
const act = Object.fromEntries(RULES.acts.map((a) => [a.key, a]));
const here = () => place(location.hostname, location.pathname);
const refused = Boolean(navigator.globalPrivacyControl);
const jar = (name) => document.cookie.split("; ").find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const keep = (name, value, days) => { document.cookie = `${name}=${value}; Domain=.${SITE}; Path=/; Max-Age=${days * 86400}; SameSite=Lax; Secure`; };
let answer = null, started = false, waiting = [], done = new Set(), seconds = 0, at = "";

function answered() {
  const said = jar(RULES.cookie.name);
  if (said === "yes" || said === "no") return said;
  // /first가 먼저 쓰던 자리에 남은 답을 옮겨 온다.
  try { const old = localStorage.getItem(RULES.cookie.name); if (old === "yes" || old === "no") { keep(RULES.cookie.name, old, RULES.cookie.days); return old; } } catch { /* 저장이 막힌 브라우저 */ }
  return null;
}
// 광고 번호: 어느 광고를 눌러 왔는지. 하위 주소로 넘어가도 이어지게 hi-ob.com 전체에 둔다.
function numbers() {
  const click = new URLSearchParams(location.search).get("fbclid");
  if (click && !jar("_fbc")?.endsWith(`.${click}`)) keep("_fbc", `fb.1.${Date.now()}.${click}`, 90);
  if (!jar("_fbp")) keep("_fbp", `fb.1.${Date.now()}.${Math.floor(Math.random() * 1e10)}`, 90);
  return { fbp: jar("_fbp"), fbc: jar("_fbc") };
}
function load(src) { const s = document.createElement("script"); s.src = src; s.async = true; document.head.append(s); }
// 광고 꼬리 말고 다른 값이 붙은 주소에서는 바깥 태그를 싣지 않는다. 태그가 주소를 통째로 읽어 가기 때문이다.
const bare = () => clean(location.href) === location.href.split("#")[0];
function gtag() { window.dataLayer.push(arguments); }
function start() {
  if (started) return;
  started = true;
  window.dataLayer = window.dataLayer || [];
  if (!bare()) return;
  gtag("set", { page_location: clean(location.href), page_referrer: clean(document.referrer) });
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  load(`https://www.googletagmanager.com/gtm.js?id=${GTM}`);
  if (!window.fbq) {
    const fbq = function () { if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments); else fbq.queue.push(arguments); };
    Object.assign(fbq, { queue: [], loaded: true, version: "2.0", push: fbq, disablePushState: true });
    window.fbq = window._fbq = fbq;
  }
  load("https://connect.facebook.net/en_US/fbevents.js");
  window.fbq("init", PIXEL);
}
function tell({ key, id, product, page, title, more, who, server }) {
  const a = act[key], { fbp, fbc } = numbers(), name = more?.kind ? `${product}:${more.kind}` : product;
  if (window.fbq) window.fbq(a.own ? "trackCustom" : "track", a.meta, key === "arrive" ? {} : { content_name: name, content_category: product }, { eventID: id });
  const facts = { event_id: id, event_name: a.meta, action_source: "website", event_source_url: page, page_location: page, page_title: title, page_path: new URL(page).pathname, content_name: name, product, ...more };
  const tag = more?.kind === "kakao" ? "kakao_chat_click" : a.tag;
  if (tag) window.dataLayer.push({ ...facts, event: tag, ...(key === "half" && { scroll_threshold: RULES.half }) });
  // 태그 매니저에 태그가 없는 행동은 받을 곳을 적어야 도착한다.
  else if (a.google) gtag("event", a.google, { ...facts, send_to: GA });
  if (a.server && server !== false) fetch(`${location.hostname === SITE ? "" : `https://${SITE}`}/api/track-view`, {
    method: "POST", mode: location.hostname === SITE ? "same-origin" : "no-cors", keepalive: true, headers: { "content-type": "text/plain" },
    body: JSON.stringify({ eventSourceUrl: page, eventId: id, eventName: a.meta, contentName: name, fbp, fbc, ...who }),
  }).catch(() => {});
}
function did(key, more, extra = {}) {
  const product = here();
  if (!product || refused || answer === "no") return;
  const once = `${key} ${more?.kind ?? more?.to ?? ""}`;
  if (key !== "lead" && done.has(once)) return;
  done.add(once);
  const it = { key, id: extra.id || uid(), product, page: clean(location.href), title: document.title, more, who: extra.who, server: extra.server };
  if (answer === "yes") { start(); tell(it); } else waiting.push(it);
}
function say(next) {
  const before = answer;
  answer = next;
  keep(RULES.cookie.name, next, RULES.cookie.days);
  if (next === "yes") { start(); waiting.splice(0).forEach(tell); }
  else { waiting = []; if (before === "yes") location.reload(); }
}
function arrive() {
  const now = location.pathname;
  if (now === at) return;
  at = now; done = new Set(); seconds = 0;
  if (!here()) return;
  did("arrive");
  if (!refused && !answer) ask(say);
}
// 페이지 안에서 주소만 바뀌는 사이트: 새 페이지면 다시 도착이다. 재지 않는 화면으로 갈 때는 태그를 두고 가려고 새로 연다.
for (const name of ["pushState", "replaceState"]) {
  const was = history[name];
  history[name] = function (state, unused, url) {
    const next = url ? new URL(url, location.href) : null;
    if (started && next && next.pathname !== location.pathname && !place(next.hostname, next.pathname)) { location.assign(next); return; }
    was.apply(this, arguments);
    setTimeout(arrive);
  };
}
addEventListener("popstate", () => { if (started && !here()) location.reload(); else setTimeout(arrive); });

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
}, true);
document.addEventListener("input", (e) => { if (e.target.closest?.("form") && e.target.matches("input:not([type=search]):not([type=checkbox]):not([type=radio]),textarea")) did("begin"); }, true);
document.addEventListener("click", (e) => { if (e.target.closest?.("[data-cookie-settings]")) { e.preventDefault(); if (here()) ask(say); } });

// 접수를 마친 페이지가 부른다. 서버가 이미 알린 접수는 server: false로 부른다.
window.hiobTrack = { lead: ({ id, email, phone, server }) => did("lead", undefined, { id, who: { email, phone }, server }), applied: () => did("applied") };
document.dispatchEvent(new Event("hiob-track"));
answer = answered();
arrive();
