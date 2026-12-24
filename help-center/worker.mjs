import { PUBLIC_ROUTES, ARTICLE_PATHS } from "./src/routes.mjs";
const documents = new Set(PUBLIC_ROUTES.map((route) => route.path));
const discovery = new Set([
  "/robots.txt",
  "/google93b97dd2c655106b.html",
  "/sitemap.xml",
  "/video-sitemap.xml",
]);
const aliases = Object.fromEntries(
  Object.entries(ARTICLE_PATHS)
    .filter(([, path]) => path.startsWith("/help/troubleshooting/"))
    .map(([id, path]) => ["/help/" + id, path]),
);
const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' https://www.googletagmanager.com https://connect.facebook.net https://static.cloudflareinsights.com https://googleads.g.doubleclick.net https://www.googleadservices.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://www.facebook.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://ad.doubleclick.net https://googleads.g.doubleclick.net https://www.googleadservices.com; media-src 'self'; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://www.facebook.com https://www.google.com https://ad.doubleclick.net https://googleads.g.doubleclick.net https://www.googleadservices.com https://server-side-tagging-6hc6hrukiq-uc.a.run.app https://cloudflareinsights.com https://bded8a3c6ae-1-1053047382554.us-central1.run.app/events https://e1-0850197d5e074be58352ddc860645af6.ecs.us-east-1.on.aws/events; frame-src https://www.googletagmanager.com https://www.facebook.com https://server-side-tagging-6hc6hrukiq-uc.a.run.app; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

function applySecurityHeaders(headers) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  return headers;
}

const helpWorker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) {
      const headers = applySecurityHeaders(new Headers({ Allow: "GET, HEAD" }));
      return new Response("Method not allowed", { status: 405, headers });
    }
    const normalized = url.pathname.replace(/\/$/, "");
    const canonical =
      aliases[normalized] || (documents.has(normalized) ? normalized : null);
    if (canonical && canonical !== url.pathname) {
      url.pathname = canonical;
      if (url.hostname === "hi-ob.com") {
        url.protocol = "https:";
        url.port = "";
      }
      const headers = applySecurityHeaders(new Headers());
      headers.set("Location", url.toString());
      headers.set("Cache-Control", "public, max-age=300");
      return new Response(null, { status: 308, headers });
    }
    const inspectionReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.1\.zip|skills\/(?:inspection-guide|production-guide)-1\.3\.1\.md|skills\/hiob-(?:video|creative-edit|creative-refine|scene-planning)-1\.3\.1\/(?:SKILL\.md|references\/(?:production-workflow|inspection-guide|diagnose|treatment-template)\.md))$/.test(url.pathname);
    const sharingReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.2\.zip|skills\/(?:asset-library-guide|production-guide)-1\.3\.2\.md|skills\/hiob-video-1\.3\.2\/(?:SKILL\.md|references\/(?:production-workflow|inspection-guide|asset-library-guide)\.md))$/.test(url.pathname);
    const reelsReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.3\.zip|skills\/production-guide-1\.3\.3\.md|skills\/hiob-(?:video|creative-harness)-1\.3\.3\/(?:SKILL\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const motionReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.4\.zip|skills\/production-guide-1\.3\.4\.md|skills\/hiob-(?:video|creative-harness|creative-edit)-1\.3\.4\/(?:SKILL\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const safeZoneReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.5\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.3\.5\.md|skills\/hiob-(?:video|creative-harness|creative-edit)-1\.3\.5\/(?:SKILL\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const narratorReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.6\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.3\.6\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine)-1\.3\.6\/(?:SKILL\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const imagePlanningReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.7\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.3\.7\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine)-1\.3\.7\/(?:SKILL\.md|references\/[a-z0-9-]+\.md)|assets\/broll-(?:biological-cutaway|test-products)-1\.3\.7\.jpg)$/.test(url.pathname);
    const painFocusReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.8\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.3\.8\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine)-1\.3\.8\/(?:SKILL\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const instinctReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.3\.11\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.3\.11\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine)-1\.3\.11\/(?:SKILL\.md|AGENTS\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const capabilityReleaseAsset = /^\/help\/(?:hiob-video-skill-1\.4\.[0134569]\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.4\.[0134569]\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine|visual-direction|reference-cards|scene-planning)-1\.4\.[0134569]\/(?:SKILL\.md|AGENTS\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const humanHistoryAsset = /^\/help\/(?:hiob-video-skill-1\.5\.[12]\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide)-1\.5\.[12]\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine|visual-direction|reference-cards|scene-planning)-1\.5\.[12]\/(?:SKILL\.md|AGENTS\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const media200Asset = /^\/help\/(?:hiob-video-skill-1\.8\.1\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide|workflow|guided-production-guide)-1\.8\.1\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine|visual-direction|reference-cards|scene-planning)-1\.8\.1\/(?:SKILL\.md|AGENTS\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const errorRegistryAsset = /^\/help\/(?:hiob-video-skill-1\.9\.(?:[6789]|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36)\.zip|skills\/(?:production-guide|inspection-guide|asset-library-guide|workflow|guided-production-guide|error-recovery-guide)-1\.9\.(?:[6789]|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36)\.md|skills\/hiob-(?:video|creative-harness|creative-edit|creative-refine|visual-direction|reference-cards|scene-planning)-1\.9\.(?:[6789]|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36)\/(?:SKILL\.md|AGENTS\.md|references\/[a-z0-9-]+\.md))$/.test(url.pathname);
    const creativeSpecialistReleaseAsset = /^\/help\/skills\/hiob-(?:ad-copy-humanizer|motion-graphics|actor-performance)-1\.9\.(?:34|35|36)\/(?:SKILL\.md|references\/[a-z0-9-]+\.md)$/.test(url.pathname);
    const nativeProductionGuideAsset = url.pathname === "/help/skills/production-guide-1.21.99.md" || url.pathname === "/help/skills/production-guide-1.21.79.md" || url.pathname === "/help/skills/production-guide-1.21.78.md" || url.pathname === "/help/skills/production-guide-1.21.77.md" || url.pathname === "/help/skills/production-guide-1.21.64.md" || url.pathname === "/help/skills/production-guide-1.21.10.md" || url.pathname === "/help/skills/production-guide-1.21.8.md" || url.pathname === "/help/skills/production-guide-1.21.2.md" || url.pathname === "/help/skills/production-guide-1.13.45.md" || url.pathname === "/help/skills/production-guide-1.13.46.md" || url.pathname === "/help/skills/production-guide-1.13.47.md" || url.pathname === "/help/skills/production-guide-1.13.48.md" || url.pathname === "/help/skills/production-guide-1.14.0.md" || url.pathname === "/help/skills/production-guide-1.14.1.md" || url.pathname === "/help/skills/guided-production-guide-1.14.1.md" || url.pathname === "/help/skills/production-guide-1.15.0.md" || url.pathname === "/help/skills/guided-production-guide-1.15.0.md" || url.pathname === "/help/skills/production-guide-1.15.1.md" || url.pathname === "/help/skills/guided-production-guide-1.15.1.md" || url.pathname === "/help/skills/production-guide-1.15.2.md" || url.pathname === "/help/skills/guided-production-guide-1.15.2.md";
    const asset = nativeProductionGuideAsset || creativeSpecialistReleaseAsset || errorRegistryAsset || media200Asset || humanHistoryAsset || capabilityReleaseAsset || instinctReleaseAsset || painFocusReleaseAsset || imagePlanningReleaseAsset || narratorReleaseAsset || safeZoneReleaseAsset || motionReleaseAsset || reelsReleaseAsset || sharingReleaseAsset || inspectionReleaseAsset || /^\/help\/skills\/creative-vault-(?:2026-09-29|2026-10-08\.1)(?:\.zip|\/(?:[0-9]{2}-[A-Z-]+\.md|manifest\.json))$/.test(url.pathname) || url.pathname === "/help/skills/advertising-playbook-2026-09-29.md" ||
      /^\/help\/(?:assets\/help-[a-f0-9]{12}\.(?:css|js)|tools\/windows-recovery-1\.(?:mjs|json)|(?:version|mcp-release)\.json|skills\/production-guide-1\.(?:[013]\.0|2\.6)\.md|skills\/production-guide-0\.(?:6\.[1234]|9\.(?:[012456789]|1[0123456789]))\.md|hiob-video-skill-1\.[012]\.0\.zip|skills\/hiob-creative-edit-(?:0\.9\.17|1\.1\.0)\/SKILL\.md|skills\/hiob-video(?:-1\.[12]\.0)?\/(?:SKILL\.md|references\/production-workflow\.md))$/.test(
        url.pathname,
      );
    const known =
      documents.has(url.pathname) || discovery.has(url.pathname) || asset;
    if (documents.has(url.pathname)) url.pathname += "/index.html";
    else if (!known) url.pathname = "/help/404.html";
    const response = await env.ASSETS.fetch(new Request(url, request));
    const headers = applySecurityHeaders(new Headers(response.headers));
    const cacheable = response.ok || response.status === 304;
    headers.set(
      "Cache-Control",
      !known || !cacheable
        ? "no-store"
        : asset && url.pathname.includes("/assets/")
          ? "public, max-age=31536000, immutable"
          : "public, max-age=0, must-revalidate",
    );
    if (!known || response.status === 404)
      headers.set("X-Robots-Tag", "noindex");
    if (response.ok) {
      if (url.pathname.endsWith(".html"))
        headers.set("Content-Type", "text/html; charset=utf-8");
      if (url.pathname.endsWith(".xml"))
        headers.set("Content-Type", "application/xml; charset=utf-8");
      if (known && url.pathname.endsWith(".json"))
        headers.set("Content-Type", "application/json; charset=utf-8");
      if (known && url.pathname.endsWith('.mjs')) {
        headers.set('Content-Type', 'text/javascript; charset=utf-8');
        headers.set('Content-Disposition', 'attachment; filename="windows-recovery-1.mjs"');
      }
      if (known && url.pathname.endsWith(".md")) headers.set("Content-Type", "text/markdown; charset=utf-8");
      if (url.pathname.endsWith(".zip")) {
        headers.set("Content-Type", "application/zip");
        headers.set(
          "Content-Disposition",
          'attachment; filename="' + url.pathname.split('/').at(-1) + '"',
        );
      }
    } else if (response.status !== 304) {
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
      status: known ? response.status : 404,
      headers,
    });
  },
};
export default helpWorker;
