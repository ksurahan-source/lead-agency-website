import { mediaRange } from "./media-range.mjs";

const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' https://www.googletagmanager.com https://connect.facebook.net https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://www.facebook.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://ad.doubleclick.net; media-src 'self'; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://www.facebook.com https://www.google.com https://ad.doubleclick.net https://cloudflareinsights.com https://bded8a3c6ae-1-1053047382554.us-central1.run.app/events https://e1-0850197d5e074be58352ddc860645af6.ecs.us-east-1.on.aws/events; frame-src https://www.googletagmanager.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

function applySecurityHeaders(headers) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  return headers;
}

const landingWorker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed =
      url.pathname === "/" ||
      url.pathname === "/erp" ||
      url.pathname === "/erp/" ||
      url.pathname === "/favicon.ico" ||
      url.pathname.startsWith("/site/");
    if (!allowed) {
      const headers = applySecurityHeaders(new Headers());
      headers.set("Cache-Control", "no-store");
      headers.set("X-Robots-Tag", "noindex");
      return new Response(request.method === "HEAD" ? null : "Not found", {
        status: 404,
        headers,
      });
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      const headers = applySecurityHeaders(new Headers({ Allow: "GET, HEAD" }));
      return new Response("Method not allowed", { status: 405, headers });
    }
    if (url.pathname === "/erp/") {
      url.pathname = "/erp";
      if (url.hostname === "hi-ob.com") {
        url.protocol = "https:";
        url.port = "";
      }
      const headers = applySecurityHeaders(new Headers());
      headers.set("Location", url.toString());
      headers.set("Cache-Control", "public, max-age=300");
      return new Response(null, { status: 308, headers });
    }
    if (url.pathname === "/") url.pathname = "/index.html";
    else if (url.pathname === "/erp") url.pathname = "/erp.html";
    const response = await mediaRange(
      request,
      await env.ASSETS.fetch(new Request(url, request)),
    );
    const headers = applySecurityHeaders(new Headers(response.headers));
    const fingerprinted =
      /-[a-f0-9]{12}\.(js|css|jpg|png|mp4|vtt)$/.test(url.pathname) ||
      /^\/site\/chunks\/[\w-]+-[A-Z0-9]{8}\.js$/.test(url.pathname);
    const cacheable = response.ok || response.status === 304;
    if (cacheable) {
      headers.set(
        "Cache-Control",
        fingerprinted
          ? "public, max-age=31536000, immutable"
          : url.pathname === "/index.html" ||
              url.pathname === "/erp.html" ||
              url.pathname.endsWith("version.json")
            ? "public, max-age=0, must-revalidate"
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
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status,
      headers,
    });
  },
};

export default landingWorker;
