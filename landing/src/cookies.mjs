import { startTags } from "./tags.mjs";
// 쿠키 동의: 대답하기 전에는 아무것도 보내지 않는다. 동의하면 방문과 접수를 Meta에 알린다.
const KEY = "hiob-cookies";
const live = location.hostname === "hi-ob.com", refused = Boolean(navigator.globalPrivacyControl);
const box = document.getElementById("cookies");
let answer = null, order = null;
try { answer = localStorage.getItem(KEY); } catch { /* 저장이 막힌 브라우저에서는 이번 방문에만 기억한다 */ }

function tellOrder() {
  if (!live || !order) return;
  const { id, reach } = order, parts = reach.split(", ");
  order = null;
  window.fbq("track", "Lead", { content_name: "first-video" }, { eventID: id });
  // 광고 차단기가 픽셀을 막아도 접수는 전해지게 서버로도 알린다. 번호가 같아 한 번으로 센다.
  fetch("/api/track-view", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventSourceUrl: location.href, eventId: id, eventName: "Lead", contentName: "first-video",
      phone: parts.find((p) => !p.includes("@")), email: parts.find((p) => p.includes("@")),
    }),
    keepalive: true,
  }).catch(() => {});
}
function begin() { if (live) startTags(); tellOrder(); }
export function ordered(id, reach) { order = { id, reach }; if (answer === "yes" && !refused) tellOrder(); }

function say(next) {
  const before = answer;
  answer = next;
  try { localStorage.setItem(KEY, next); } catch { /* 위와 같다 */ }
  box.hidden = true;
  if (next === "yes") begin();
  // 이미 실린 태그는 새로 열어야 멈춘다.
  else if (before === "yes") location.reload();
}
document.getElementById("cookies-yes").addEventListener("click", () => say("yes"));
document.getElementById("cookies-no").addEventListener("click", () => say("no"));
document.getElementById("cookies-again").addEventListener("click", () => { box.hidden = false; document.getElementById("cookies-yes").focus(); });
if (!refused) {
  if (answer === "yes") begin();
  else if (answer !== "no") box.hidden = false;
}
