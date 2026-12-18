import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import worker from "./worker.mjs";

test("published assets are only the new film and its own component references", async () => {
  const html = await readFile(
    new URL("./dist/index.html", import.meta.url),
    "utf8",
  );
  const files = await readdir(new URL("./dist/site/media/", import.meta.url));
  assert.doesNotMatch(html, /hiob-reel|viewok|showcase\/|hiob-product-film/);
  assert.ok(files.some((f) => /^hiob-film-[a-f0-9]{12}\.mp4$/.test(f)));
  assert.ok(
    files.some((f) => /^hiob-scroll-mobile-[a-f0-9]{12}\.mp4$/.test(f)),
  );
  for (const file of files) {
    assert.ok(html.includes(`/site/media/${file}`), file);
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

test("homepage start calls open the welcome hub while login returns to the same hub", async () => {
  const html = await readFile(new URL('./dist/index.html', import.meta.url), 'utf8');
  assert.equal([...html.matchAll(/href="https:\/\/studio\.hi-ob\.com\/start"/g)].length, 3);
  assert.ok(html.includes('href="https://studio.hi-ob.com/studio/login?next=%2Fstart"'));
  assert.doesNotMatch(html, /next=%2Fmcp|studio\.hi-ob\.com\/onboarding/);
  const steps = html.match(/<div class="start-steps">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(steps, 'visible signup and setup steps');
  assert.ok(steps.indexOf('가입·이메일 확인') < steps.indexOf('내 정보·작업공간'));
  assert.ok(steps.indexOf('내 정보·작업공간') < steps.indexOf('첫 프로젝트·Codex 연결'));
});

test("homepage encompasses both HIOB Studio and HIOB ERP without forbidden placeholder strings", async () => {
  const html = await readFile(new URL("./dist/index.html", import.meta.url), "utf8");
  assert.ok(html.includes('href="/erp"'), "links to dedicated /erp page");
  assert.ok(html.includes("HIOB Studio"), "names HIOB Studio");
  assert.ok(html.includes("HIOB ERP"), "names HIOB ERP");
  assert.ok(html.includes('href="https://erp.hi-ob.com/docs/api"'), "links to ERP API docs");
  assert.doesNotMatch(html, /올리브코스메틱|최수라|sura@hi-ob\.com/);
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

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1, "includes structured data JSON-LD");
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /type="application\/ld\+json"/, "no executable inline scripts allowed");
    assert.doesNotThrow(() => JSON.parse(body), "JSON-LD parses cleanly");
  }
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "no inline event handlers");
  assert.doesNotMatch(html, /올리브코스메틱|최수라|sura@hi-ob\.com/);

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
  assert.doesNotMatch(visible, /(?:^|[^\d])35(?:[^\d]|$)/, "must not claim 35 endpoints");
});

test("worker serves /erp with security headers, redirects /erp/ with 308, and rejects unknown subpaths", async () => {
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

  const missing = await worker.fetch(
    new Request("https://hi-ob.com/erp/unknown"),
    env,
  );
  assert.equal(missing.status, 404);
});
