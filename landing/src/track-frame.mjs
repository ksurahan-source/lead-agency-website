import { RULES, clean, place } from "./track-rules.mjs";
// 격리된 창 안. 여기에는 칸도 글도 없다. 부모 페이지가 건네준 행동만 Meta와 Google에 전한다.
const PIXEL = "1715625702927911", GA = "G-ZSRNLEWD1F", RELAY = "https://server-side-tagging-6hc6hrukiq-uc.a.run.app";
const act = Object.fromEntries(RULES.acts.map((a) => [a.key, a]));
function load(src) { const s = document.createElement("script"); s.src = src; s.async = true; document.head.append(s); }
function gtag() { window.dataLayer.push(arguments); }
function begin() {
  let told; try { told = JSON.parse(decodeURIComponent(location.hash.slice(1))); } catch { return; }
  let page; try { page = new URL(clean(told.page)); } catch { return; }
  if (window.parent === window || page.protocol !== "https:" || !place(page.hostname, page.pathname)) return;
  // 태그가 읽을 주소를 다듬은 것으로 바꾼 다음에 태그를 부른다.
  history.replaceState(null, "", page.pathname + page.search);
  document.title = String(told.title || "").slice(0, 200);
  window.dataLayer = window.dataLayer || [];
  const all = (v) => ({ ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v });
  gtag("consent", "default", all("denied")); gtag("consent", "update", all("granted"));
  gtag("js", new Date());
  gtag("config", GA, { send_page_view: false, server_container_url: RELAY, page_location: page.href, page_referrer: clean(String(told.from || "")), page_title: document.title });
  load(`https://www.googletagmanager.com/gtag/js?id=${GA}`);
  const fbq = function () { if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments); else fbq.queue.push(arguments); };
  Object.assign(fbq, { queue: [], loaded: true, version: "2.0", push: fbq, disablePushState: true });
  window.fbq = window._fbq = fbq;
  fbq("set", "autoConfig", false, PIXEL);
  fbq("init", PIXEL, told.visitor ? { external_id: String(told.visitor) } : {});
  load("https://connect.facebook.net/en_US/fbevents.js");
  addEventListener("message", (e) => {
    if (e.source !== window.parent || e.origin !== page.origin) return;
    // 동의를 거두면 태그가 이 창에 남긴 기록을 지운다.
    if (e.data === "forget") { try { localStorage.clear(); sessionStorage.clear(); } catch { /* 저장이 막힌 브라우저 */ } return; }
    if (!act[e.data?.key]) return;
    const { key, id, name, product, more, meta, spent } = e.data, a = act[key];
    if (meta) fbq(a.own ? "trackCustom" : "track", a.meta, key === "arrive" ? {} : { content_name: name, content_category: product }, { eventID: id });
    if (a.google) gtag("event", a.google, { event_id: id, content_name: name, product, engagement_time_msec: Math.max(1, Number(spent) || 0) * 1000, page_location: page.href, page_title: document.title, ...(more?.to && { press_to: more.to }), ...(more?.kind && { contact_kind: more.kind }), send_to: GA });
  });
  window.parent.postMessage("hiob-tags-ready", page.origin);
}
begin();
