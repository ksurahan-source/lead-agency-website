import { mediaRange } from "./media-range.mjs";
import { count, takeLines } from "./lines.mjs";
import { takeOrder, tidy } from "./video-order.mjs";
import { countAct } from "../lib/acts.js";
import { place } from "./src/track-rules.mjs";

const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self' https://cloudflareinsights.com; frame-src https://tags.hi-ob.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const TAG_HOST = "tags.hi-ob.com";
// 바깥 태그가 도는 격리 창. 우리 페이지 안에서만 열리고, 여기에는 손님이 적는 칸이 없다.
// 픽셀 설정에 걸린 중계 서버처럼 우리가 모르는 곳으로는 아무것도 보내지 못한다.
const TAG_HOSTS = "https://*.facebook.com https://*.facebook.net https://www.google.com https://www.google.co.kr https://*.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://*.doubleclick.net https://www.googleadservices.com https://server-side-tagging-6hc6hrukiq-uc.a.run.app";
const TAG_FRAME_POLICY =
  `default-src 'none'; script-src 'self' https://www.googletagmanager.com https://connect.facebook.net https://googleads.g.doubleclick.net https://www.googleadservices.com; style-src 'unsafe-inline'; img-src ${TAG_HOSTS}; connect-src ${TAG_HOSTS}; frame-src ${TAG_HOSTS}; base-uri 'none'; form-action https://www.facebook.com; frame-ancestors https://hi-ob.com https://studio.hi-ob.com https://erp.hi-ob.com`;

function applySecurityHeaders(headers) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  return headers;
}

// 광고별로 몇 번 열렸는지만 센다. 쿠키도, IP도, 누구인지도 보지 않는다. 동의한 방문과 견주어 동의율을 안다.
function countLoad(request, url, response, env, ctx) {
  const product = place(url.hostname, url.pathname);
  if (!product || request.method !== "GET" || !(response.ok || response.status === 304) || request.headers.get("sec-fetch-dest") !== "document" || !env.DB) return;
  ctx?.waitUntil(countAct(env.DB, { event: "Load", product, address: url.href, campaign: url.searchParams.get("utm_campaign"), ad: url.searchParams.get("utm_content"), told: false }));
}
const landingWorker = {
  async scheduled(event, env) {
    await tidy(env);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/first/ask" && request.method === "POST") {
      const taken = await takeOrder(request, env, ctx);
      applySecurityHeaders(taken.headers);
      return taken;
    }
    // 격리 창은 자기 주소에서만 열린다. 우리 페이지와 같은 주소에서 열리면 페이지 안을 볼 수 있다.
    const framed = ["/site/tags.html", "/site/tags.js"].includes(url.pathname);
    if (framed !== (url.hostname === TAG_HOST)) return new Response("Not found", { status: 404, headers: applySecurityHeaders(new Headers({ "Cache-Control": "no-store" })) });
    if (url.pathname === "/lines" && request.method === "POST") {
      const lines = await takeLines(request, env, ctx);
      applySecurityHeaders(lines.headers);
      return lines;
    }
    const allowed =
      url.pathname === "/" ||
      url.pathname === "/erp" ||
      url.pathname === "/erp/" ||
      url.pathname === "/first" ||
      url.pathname === "/first/" ||
      url.pathname === "/first/ask" ||
      url.pathname === "/studio" ||
      url.pathname === "/studio/" ||
      url.pathname === "/lines" ||
      url.pathname === "/favicon.ico" ||
      url.pathname.startsWith("/site/");
    // The "/*" route brings every path here; the rest belongs to the old Pages app.
    if (!allowed) {
      const old = await fetch(request);
      countLoad(request, url, old, env, ctx);
      return old;
    }
    const asked = new URL(url);
    const asking = url.pathname === "/first/ask" || url.pathname === "/lines";
    if (asking || !["GET", "HEAD"].includes(request.method)) {
      const headers = applySecurityHeaders(new Headers({ Allow: asking ? "POST" : "GET, HEAD" }));
      return new Response("Method not allowed", { status: 405, headers });
    }
    if (["/erp/", "/first/", "/studio/"].includes(url.pathname)) {
      url.pathname = url.pathname.slice(0, -1);
      if (url.hostname === "hi-ob.com") {
        url.protocol = "https:";
        url.port = "";
      }
      const headers = applySecurityHeaders(new Headers());
      headers.set("Location", url.toString());
      headers.set("Cache-Control", "public, max-age=300");
      return new Response(null, { status: 308, headers });
    }
    // 홈을 연 횟수만 센다. 쿠키도 손님 정보도 없다.
    if (url.pathname === "/" && request.method === "GET" && request.headers.get("sec-fetch-dest") === "document" && env.DB) ctx?.waitUntil(count(env, "open").catch(() => {}));
    if (url.pathname === "/") url.pathname = "/index.html";
    else if (url.pathname === "/studio") url.pathname = "/studio.html";
    else if (url.pathname === "/erp") url.pathname = "/erp.html";
    else if (url.pathname === "/first") url.pathname = "/first.html";
    const response = await mediaRange(
      request,
      await env.ASSETS.fetch(new Request(url, request)),
    );
    countLoad(request, asked, response, env, ctx);
    const headers = applySecurityHeaders(new Headers(response.headers));
    const fingerprinted =
      /-[a-f0-9]{12}\.(js|css|jpg|png|mp4|m4a|vtt)$/.test(url.pathname) ||
      /^\/site\/chunks\/[\w-]+-[A-Z0-9]{8}\.js$/.test(url.pathname);
    const cacheable = response.ok || response.status === 304;
    if (cacheable) {
      headers.set(
        "Cache-Control",
        fingerprinted
          ? "public, max-age=31536000, immutable"
          : url.pathname === "/index.html" ||
              url.pathname === "/erp.html" ||
              url.pathname === "/first.html" ||
              url.pathname === "/studio.html" ||
              url.pathname.endsWith("version.json")
            ? "public, max-age=0, must-revalidate"
            : ["/site/hiob-track.js", "/site/tags.js", "/site/tags.html"].includes(url.pathname)
              ? "public, max-age=600"
              : "public, max-age=86400",
      );
      if (response.ok) {
        if (url.pathname === "/favicon.ico") {
          headers.set("Content-Type", "image/x-icon");
        } else if (url.pathname.endsWith(".html")) {
          headers.set("Content-Type", "text/html; charset=utf-8");
        }
      }
    } else {
      headers.set("Cache-Control", "no-store");
      if (response.status === 404) headers.set("X-Robots-Tag", "noindex");
      const contentType = headers.get("Content-Type");
      if (
        contentType &&
        contentType.toLowerCase().startsWith("text/html") &&
        !/charset=/i.test(contentType)
      ) {
        headers.set("Content-Type", "text/html; charset=utf-8");
      }
    }
    if (url.pathname === "/site/tags.html") {
      headers.set("Content-Security-Policy", TAG_FRAME_POLICY);
      headers.delete("X-Frame-Options");
      headers.set("Referrer-Policy", "no-referrer");
    }
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status,
      headers,
    });
  },
};

export default landingWorker;
