import { uid } from "./uid.mjs";
// 접수 페이지의 방문 기록. 픽셀이나 태그를 싣지 않는다: Meta 픽셀은 칸에 적은 연락처까지 읽어 갈 수 있다.
// 우리 서버에 온 주소만 알리고, 서버가 Meta에 방문 한 번으로 전한다. 연락처는 들어가지 않는다.
if (location.hostname === "hi-ob.com" && !navigator.globalPrivacyControl) {
  fetch("/api/track-view", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventSourceUrl: location.href, eventId: uid(), eventName: "PageView" }),
    keepalive: true,
  }).catch(() => {});
}
