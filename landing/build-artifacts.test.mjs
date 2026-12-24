import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import worker from "./worker.mjs";

test("published assets are only the new film and its own component references", async () => {
  const html = await readFile(
    new URL("./dist/studio.html", import.meta.url),
    "utf8",
  );
  const erpHtml = await readFile(
    new URL("./dist/erp.html", import.meta.url),
    "utf8",
  );
  // 값이 모두 정해지면 첫 편 페이지도 함께 나간다.
  const firstHtml = await readFile(new URL("./dist/first.html", import.meta.url), "utf8").catch(() => "");
  const homeHtml = await readFile(new URL("./dist/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(homeHtml, /hiob-reel|viewok|showcase\/|hiob-product-film/);
  const files = await readdir(new URL("./dist/site/media/", import.meta.url));
  assert.doesNotMatch(html, /hiob-reel|viewok|showcase\/|hiob-product-film/);
  assert.doesNotMatch(erpHtml, /hiob-reel|viewok|showcase\/|hiob-product-film/);
  assert.ok(files.some((f) => /^hiob-film-[a-f0-9]{12}\.mp4$/.test(f)));
  assert.ok(
    files.some((f) => /^hiob-scroll-mobile-[a-f0-9]{12}\.mp4$/.test(f)),
  );
  assert.ok(
    files.some((f) => /^erp-og-[a-f0-9]{12}\.jpg$/.test(f)),
    "fingerprinted ERP OG image is published",
  );
  for (const file of files) {
    assert.ok(
      homeHtml.includes(`/site/media/${file}`) || html.includes(`/site/media/${file}`) || erpHtml.includes(`/site/media/${file}`) || firstHtml.includes(`/site/media/${file}`),
      file,
    );
    const content = await readFile(
      new URL(`./dist/site/media/${file}`, import.meta.url),
    );
    assert.ok(
      file.includes(
        createHash("sha256").update(content).digest("hex").slice(0, 12),
      ),
    );
  }
});
test("page loads the small entry first and the separately bundled Three.js stage on demand", async () => {
  const meta = JSON.parse(
    await readFile(new URL("./dist/site/version.json", import.meta.url)),
  );
  const entry = await readFile(
    new URL(`./dist/site/${meta.assets.js.file}`, import.meta.url),
    "utf8",
  );
  assert.ok(meta.assets.js.bytes < 15000);
  assert.match(entry, /import\("\.\/chunks\/stage-three-/);
  const match = entry.match(/import\("(\.\/chunks\/stage-three-[^"]+)"/);
  assert.ok(
    (await readFile(new URL(`./dist/site/${match[1]}`, import.meta.url)))
      .length > 10000,
  );
});
test("fingerprinted film and chunks are immutable but release marker is revalidated", async () => {
  const env = { ASSETS: { fetch: async () => new Response("asset") } };
  for (const path of [
    "/site/chunks/stage-three-ABCDEFG8.js",
    "/site/media/hiob-film-012345abcdef.mp4",
    "/site/landing-abcdef012345.js",
  ]) {
    const result = await worker.fetch(
      new Request(`https://hi-ob.com${path}`),
      env,
    );
    assert.match(result.headers.get("cache-control"), /immutable/);
  }
  const result = await worker.fetch(
    new Request("https://hi-ob.com/site/version.json"),
    env,
  );
  assert.match(result.headers.get("cache-control"), /must-revalidate/);
});

test("studio page start calls open the welcome hub while login returns to the same hub", async () => {
  const html = await readFile(new URL('./dist/studio.html', import.meta.url), 'utf8');
  assert.equal([...html.matchAll(/href="https:\/\/studio\.hi-ob\.com\/start"/g)].length, 3);
  assert.ok(html.includes('href="https://studio.hi-ob.com/studio/login?next=%2Fstart"'));
  assert.doesNotMatch(html, /next=%2Fmcp|studio\.hi-ob\.com\/onboarding/);
  const steps = html.match(/<div class="start-steps">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(steps, 'visible signup and setup steps');
  assert.ok(steps.indexOf('가입·이메일 확인') < steps.indexOf('내 정보·작업공간'));
  assert.ok(steps.indexOf('내 정보·작업공간') < steps.indexOf('첫 프로젝트·Codex 연결'));
});

test("studio page names both HIOB Studio and HIOB ERP without forbidden placeholder strings", async () => {
  const html = await readFile(new URL("./dist/studio.html", import.meta.url), "utf8");
  assert.ok(html.includes('href="/erp"'), "links to dedicated /erp page");
  assert.ok(html.includes("HIOB Studio"), "names HIOB Studio");
  assert.ok(html.includes("HIOB ERP"), "names HIOB ERP");
  assert.ok(html.includes('href="https://erp.hi-ob.com/docs/api"'), "links to ERP API docs");
  assert.ok(html.includes('<meta property="og:locale" content="ko_KR" />'), "declares og:locale");
  assert.ok(html.includes("HIOB Studio에서 HIOB와 LLM은"), "scopes LLM FAQ to Studio");
  assert.ok(html.includes("HIOB Studio를 쓰려면 Codex가 있어야 하나요?"), "scopes Codex FAQ to Studio");
  assert.ok(html.includes("erp_ai_quota = 0"), "mentions ERP default AI quota in pricing FAQ");
  // 대표자 이름은 하단 사업자 정보에만 나온다.
  assert.doesNotMatch(html.replace(/<div class="footer-biz"[\s\S]*?<\/div>/, ""), /올리브코스메틱|최수라|sura@hi-ob\.com/);
});

test("dedicated ERP page is built with inlined CSS, strict CSP safety, and factual disclosures", async () => {
  const html = await readFile(new URL("./dist/erp.html", import.meta.url), "utf8");
  const meta = JSON.parse(
    await readFile(new URL("./dist/site/version.json", import.meta.url), "utf8"),
  );
  assert.ok(meta.assets.erpCss?.file?.startsWith("erp-"), "records fingerprinted erpCss");
  const css = await readFile(
    new URL(`./dist/site/${meta.assets.erpCss.file}`, import.meta.url),
    "utf8",
  );
  assert.equal(Buffer.byteLength(css, "utf8"), meta.assets.erpCss.bytes);
  assert.ok(css.length > 1000, "non-empty minified ERP stylesheet");
  assert.ok(html.includes("<style>"), "ERP CSS is inlined");
  assert.ok(!html.includes('href="/site/erp.css"'), "unhashed ERP CSS link placeholder replaced");
  assert.ok(html.includes('<link rel="canonical" href="https://hi-ob.com/erp" />'));
  assert.ok(html.includes('href="https://erp.hi-ob.com/signup"'));
  assert.ok(html.includes('href="https://erp.hi-ob.com/docs/api"'));
  const ogMatch = html.match(
    /<meta\s+property="og:image"\s+content="(https:\/\/hi-ob\.com\/site\/media\/erp-og-[a-f0-9]{12}\.jpg)"\s*\/>/,
  );
  assert.ok(ogMatch, "ERP page exposes fingerprinted og:image");
  assert.ok(html.includes('<meta property="og:image:width" content="1200" />'));
  assert.ok(html.includes('<meta property="og:image:height" content="630" />'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image" />'));
  assert.match(
    html,
    new RegExp(`<meta\\s+name="twitter:image"\\s+content="${ogMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*\\/>`),
  );

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1, "includes structured data JSON-LD");
  // The one executable script is the visit measurement the homepage also uses.
  const measured = scripts.filter(([, attrs]) => /src=/.test(attrs));
  assert.equal(measured.length, 1);
  assert.match(measured[0][1], /type="module" src="\/site\/erp-[a-f0-9]{12}\.js"/);
  assert.equal(measured[0][2], "");
  const code = await readFile(new URL(`./dist${measured[0][1].match(/src="([^"]+)"/)[1]}`, import.meta.url), "utf8");
  for (const say of ["GTM-P74PV945", "1715625702927911", "/api/track-view", "globalPrivacyControl"]) assert.ok(code.includes(say), say);
  assert.ok(code.length < 4000, `measurement only, not the homepage script: ${code.length}`);
  for (const [, attrs, body] of scripts.filter((s) => !measured.includes(s))) {
    assert.match(attrs, /type="application\/ld\+json"/, "no executable inline scripts allowed");
    assert.doesNotThrow(() => JSON.parse(body), "JSON-LD parses cleanly");
  }
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "no inline event handlers");
  // 대표자 이름은 하단 사업자 정보에만 나온다.
  assert.doesNotMatch(html.replace(/<div class="footer-biz"[\s\S]*?<\/div>/, ""), /올리브코스메틱|최수라|sura@hi-ob\.com/);

  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
  assert.ok(html.includes("erp_query_records"), "uses real MCP query tool name");
  assert.ok(html.includes("object_slug"), "uses required object_slug argument key");
  assert.ok(!html.includes("tools/list 응답 도구명"), "no placeholder MCP tool name");
  assert.ok(visible.includes("36"));
  assert.ok(visible.includes("74"));
  assert.ok(visible.includes("vendor"));
  assert.ok(visible.includes("department"));
  assert.ok(visible.includes("화면 구성 예시"));
  assert.ok(visible.includes("실시간 외부 웹 검색을 수행하지 않으며"));
  assert.ok(visible.includes("감사 이력 기록만 수행하며"));
  assert.ok(visible.includes("별도 워크플로우·웹훅 설정"));
  assert.ok(visible.includes("미리보기 단계"));
  assert.ok(visible.includes("이메일·비밀번호 인증"));
  assert.ok(visible.includes("로그인과 가입은 현재 이메일·비밀번호 인증만"));
  assert.ok(visible.includes("/recover"));
  assert.ok(visible.includes("리드(연락처 상태"));
  assert.ok(visible.includes("1 MiB"));
  assert.ok(visible.includes("500행"));
  assert.ok(visible.includes("다중 관계 구분자 분리"));
  assert.ok(visible.includes("OAuth 2.0 PKCE"));
  assert.ok(visible.includes("/api/mcp/erp"));
  assert.doesNotMatch(visible, /(?:^|[^\d])35(?:[^\d]|$)/, "must not claim 35 endpoints");
});

test("worker serves /erp with security headers, and redirects /erp/ with 308", async () => {
  const seen = [];
  const env = {
    ASSETS: {
      async fetch(request) {
        const pathname = new URL(request.url).pathname;
        seen.push(pathname);
        if (pathname === "/erp.html") {
          return new Response("<!doctype html><h1>HIOB ERP</h1>", {
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }
        return new Response("Not found", { status: 404 });
      },
    },
  };
  const ok = await worker.fetch(new Request("https://hi-ob.com/erp"), env);
  assert.equal(ok.status, 200);
  assert.deepEqual(seen, ["/erp.html"]);
  assert.match(ok.headers.get("cache-control"), /must-revalidate/);
  assert.ok(ok.headers.get("content-security-policy"));
  assert.equal(ok.headers.get("x-frame-options"), "DENY");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  assert.equal(ok.headers.get("referrer-policy"), "strict-origin-when-cross-origin");

  const redir = await worker.fetch(new Request("https://hi-ob.com/erp/"), env);
  assert.equal(redir.status, 308);
  assert.equal(redir.headers.get("location"), "https://hi-ob.com/erp");
  assert.equal(redir.headers.get("cache-control"), "public, max-age=300");
  assert.ok(redir.headers.get("content-security-policy"));
  assert.equal(redir.headers.get("x-frame-options"), "DENY");
  assert.equal(redir.headers.get("x-content-type-options"), "nosniff");

  for (const path of ["/erp", "/erp/"]) {
    const post = await worker.fetch(
      new Request(`https://hi-ob.com${path}`, { method: "POST" }),
      env,
    );
    assert.equal(post.status, 405, `POST ${path}`);
  }
});

test("landing publishes unified favicon suite and multi-size ICO", async () => {
  const expectedSvg = await readFile(new URL("../public/favicon.svg", import.meta.url));
  const distSvg = await readFile(new URL("./dist/site/favicon.svg", import.meta.url));
  assert.deepEqual(distSvg, expectedSvg, "landing favicon.svg matches public/favicon.svg");

  const landingIco = await readFile(new URL("./public/favicon.ico", import.meta.url));
  const rootIco = await readFile(new URL("../public/favicon.ico", import.meta.url));
  const distIco = await readFile(new URL("./dist/favicon.ico", import.meta.url));
  assert.deepEqual(landingIco, rootIco);
  assert.deepEqual(distIco, landingIco);
  assert.equal(landingIco.readUInt16LE(0), 0);
  assert.equal(landingIco.readUInt16LE(2), 1);
  assert.equal(landingIco.readUInt16LE(4), 2, "ICO holds 16x16 and 32x32 entries");

  assert.deepEqual(
    await readFile(new URL("./dist/site/favicon-32.png", import.meta.url)),
    await readFile(new URL("../public/favicon-32.png", import.meta.url)),
  );
  assert.deepEqual(
    await readFile(new URL("./dist/site/apple-icon.png", import.meta.url)),
    await readFile(new URL("../public/apple-icon.png", import.meta.url)),
  );

  for (const file of ["./dist/studio.html", "./dist/erp.html"]) {
    const html = await readFile(new URL(file, import.meta.url), "utf8");
    assert.ok(html.includes('<link rel="icon" href="/favicon.ico?v=2" sizes="any" />'), file);
    assert.ok(html.includes('<link rel="icon" href="/site/favicon.svg?v=2" type="image/svg+xml" />'), file);
    assert.ok(html.includes('<link rel="icon" href="/site/favicon-32.png?v=2" type="image/png" sizes="32x32" />'), file);
    assert.ok(html.includes('<link rel="apple-touch-icon" href="/site/apple-icon.png?v=2" />'), file);
    assert.ok(!html.includes("<!-- LOGO -->") && !/>\s*hiob<(span|i)/.test(html), `${file} has the drawn logo, not letters`);
    assert.ok(html.match(/<svg class="logo"/g).length >= 2, file);
  }

  const wrangler = await readFile(new URL("./wrangler.toml", import.meta.url), "utf8");
  assert.ok(wrangler.includes('pattern = "hi-ob.com/favicon.ico"'));
});

test("landing worker guards error caching, secures 404/405/308, strips HEAD body, normalizes http /erp/, and serves /favicon.ico", async () => {
  const assertSecurity = (res, label) => {
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", label);
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin", label);
    assert.equal(res.headers.get("x-frame-options"), "DENY", label);
    assert.equal(
      res.headers.get("permissions-policy"),
      "camera=(), microphone=(), geolocation=()",
      label,
    );
    assert.ok(res.headers.get("content-security-policy"), label);
  };
  const env = {
    ASSETS: {
      async fetch(request) {
        const { pathname } = new URL(request.url);
        if (pathname === "/erp.html") {
          return new Response("<!doctype html><h1>ERP</h1>", {
            headers: { "Content-Type": "text/html" },
          });
        }
        if (pathname === "/favicon.ico") {
          return new Response(new Uint8Array([0, 0, 1, 0]), {
            headers: { "Content-Type": "application/octet-stream" },
          });
        }
        if (pathname === "/site/landing-abcdef012345.js") {
          return new Response("boom", { status: 500 });
        }
        return new Response("missing", { status: 404, headers: { "Content-Type": "text/plain" } });
      },
    },
  };

  const missingAsset = await worker.fetch(
    new Request("https://hi-ob.com/site/media/missing-012345abcdef.jpg"),
    env,
  );
  assert.equal(missingAsset.status, 404);
  assert.equal(missingAsset.headers.get("cache-control"), "no-store");
  assert.equal(missingAsset.headers.get("x-robots-tag"), "noindex");
  assertSecurity(missingAsset, "asset 404");

  const errAsset = await worker.fetch(
    new Request("https://hi-ob.com/site/landing-abcdef012345.js"),
    env,
  );
  assert.equal(errAsset.status, 500);
  assert.equal(errAsset.headers.get("cache-control"), "no-store");
  assert.equal(errAsset.headers.get("x-robots-tag"), null);
  assertSecurity(errAsset, "asset 500");

  const unknown = await worker.fetch(new Request("https://hi-ob.com/site/unknown"), env);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.headers.get("cache-control"), "no-store");
  assert.equal(unknown.headers.get("x-robots-tag"), "noindex");
  assertSecurity(unknown, "unknown 404");

  const method = await worker.fetch(
    new Request("https://hi-ob.com/erp", { method: "POST" }),
    env,
  );
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("allow"), "GET, HEAD");
  assertSecurity(method, "405");

  const httpRedir = await worker.fetch(new Request("http://hi-ob.com/erp/"), env);
  assert.equal(httpRedir.status, 308);
  assert.equal(httpRedir.headers.get("location"), "https://hi-ob.com/erp");
  assertSecurity(httpRedir, "http 308");

  const localRedir = await worker.fetch(new Request("http://127.0.0.1:8798/erp/"), env);
  assert.equal(localRedir.status, 308);
  assert.equal(localRedir.headers.get("location"), "http://127.0.0.1:8798/erp");

  const headOk = await worker.fetch(
    new Request("https://hi-ob.com/erp", { method: "HEAD" }),
    env,
  );
  assert.equal(headOk.status, 200);
  assert.equal(headOk.body, null);
  assert.equal(headOk.headers.get("content-type"), "text/html; charset=utf-8");

  const headMissing = await worker.fetch(
    new Request("https://hi-ob.com/site/nope", { method: "HEAD" }),
    env,
  );
  assert.equal(headMissing.status, 404);
  assert.equal(headMissing.body, null);

  const ico = await worker.fetch(new Request("https://hi-ob.com/favicon.ico"), env);
  assert.equal(ico.status, 200);
  assert.equal(ico.headers.get("content-type"), "image/x-icon");
  assert.equal(ico.headers.get("cache-control"), "public, max-age=86400");
  assertSecurity(ico, "favicon 200");

  const icoMissing = await worker.fetch(new Request("https://hi-ob.com/favicon.ico"), {
    ASSETS: { fetch: async () => new Response("missing", { status: 404, headers: { "Content-Type": "text/plain" } }) },
  });
  assert.equal(icoMissing.status, 404);
  assert.equal(icoMissing.headers.get("cache-control"), "no-store");
  assert.equal(icoMissing.headers.get("x-robots-tag"), "noindex");
  assert.notEqual(icoMissing.headers.get("content-type"), "image/x-icon");

  const portRedir = await worker.fetch(new Request("http://hi-ob.com:8080/erp/"), env);
  assert.equal(portRedir.status, 308);
  assert.equal(portRedir.headers.get("location"), "https://hi-ob.com/erp");

  const notModEnv = {
    ASSETS: { fetch: async () => new Response(null, { status: 304, headers: { ETag: '"v1"' } }) },
  };
  const notModHtml = await worker.fetch(new Request("https://hi-ob.com/erp"), notModEnv);
  assert.equal(notModHtml.status, 304);
  assert.equal(notModHtml.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.equal(notModHtml.headers.get("content-type"), null);
  const notModAsset = await worker.fetch(new Request("https://hi-ob.com/site/app-012345abcdef.js"), notModEnv);
  assert.equal(notModAsset.status, 304);
  assert.equal(notModAsset.headers.get("cache-control"), "public, max-age=31536000, immutable");
});
