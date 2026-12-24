import { uid } from "./uid.mjs";
// Loads the public site's existing Google and Meta tags once, and tells our server of the same visit.
let started = false;
export function startTags(eventId = uid()) {
  if (started) return;
  started = true;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const append = (src) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    document.head.appendChild(script);
  };
  append("https://www.googletagmanager.com/gtm.js?id=GTM-P74PV945");
  if (!window.fbq) {
    const fbq = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    window.fbq = fbq;
    window._fbq = fbq;
  }
  append("https://connect.facebook.net/en_US/fbevents.js");
  window.fbq("init", "1715625702927911");
  window.fbq("track", "PageView", {}, { eventID: eventId });
  fetch("/api/track-view", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventSourceUrl: location.href,
      eventId,
      eventName: "PageView",
    }),
    keepalive: true,
  }).catch(() => {});
}
