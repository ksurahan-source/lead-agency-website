import { startTags } from "./tags.mjs";
import { uid } from "./uid.mjs";
// Preserve the public site's existing analytics identities and PageView deduplication.
// No customer profile or Studio project content is sent by the landing page.
if (location.hostname === "hi-ob.com" && !navigator.globalPrivacyControl) {
  const eventId = uid();
  window.dataLayer = window.dataLayer || [];
  const startAnalytics = () => startTags(eventId);
  const timer = setTimeout(startAnalytics, 3000);
  addEventListener(
    "pointerdown",
    () => {
      clearTimeout(timer);
      startAnalytics();
    },
    { once: true, passive: true },
  );
  document
    .querySelectorAll('a[href^="https://studio.hi-ob.com/"]')
    .forEach((link) =>
      link.addEventListener("click", () =>
        window.dataLayer.push({
          event: "hiob_workspace_start",
          placement: link.closest("section")?.id || "navigation",
        }),
      ),
    );
}
