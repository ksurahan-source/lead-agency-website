// 홈의 만든 결과와 길 안내
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import worker from "./worker.mjs";
const built = (f) => readFile(new URL(`./dist/${f}`, import.meta.url));
test("H10 the home is small", async () => { const html = await built("index.html"), js = await built(String(html).match(/\/site\/(home-[a-f0-9]{12}\.js)/)[0].slice(1)); const size = gzipSync(html).length + gzipSync(js).length; assert.ok(size < 40_000, `${size}`); });
test("H13 title, address, picture and seller are right on both pages", async () => {
  for (const [f, url] of [["index.html", "https://hi-ob.com/"], ["studio.html", "https://hi-ob.com/studio"]]) { const h = String(await built(f)); assert.ok(h.includes(`rel="canonical" href="${url}"`)); assert.match(h, new RegExp(`property="og:url" content="${url}"`)); assert.match(h, /property="og:image"\s+content="https:\/\/hi-ob\.com\/site\/media\/[\w-]+-[a-f0-9]{12}\.jpg"/); assert.ok(h.includes("862-32-01771")); assert.equal(h.match(/<h1/g).length, 1); for (const m of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(m[1]); }
  assert.notEqual(String(await built("index.html")).match(/<title>(.*?)</)[1], String(await built("studio.html")).match(/<title>(.*?)</)[1]);
});
test("H8 the film page keeps its parts", async () => { const h = String(await built("studio.html")); for (const id of ['id="how"', 'id="workflow"', 'id="start"', "refine-title", "faq-title"]) assert.ok(h.includes(id), id); });
test("H11 /lines takes only POST, /studio/ goes to /studio", async () => {
  const env = { ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname) } };
  assert.equal((await worker.fetch(new Request("https://hi-ob.com/lines"), env)).status, 405); assert.equal(await (await worker.fetch(new Request("https://hi-ob.com/studio?utm_source=a"), env)).text(), "/studio.html");
  const r = await worker.fetch(new Request("https://hi-ob.com/studio/?a=1"), env); assert.equal(r.status, 308); assert.equal(r.headers.get("location"), "https://hi-ob.com/studio?a=1");
});
