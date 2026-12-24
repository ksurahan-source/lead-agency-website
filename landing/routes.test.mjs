import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "./worker.mjs";

const toml = await readFile(new URL("./wrangler.toml", import.meta.url), "utf8");
const patterns = [...toml.matchAll(/^\s*\{ pattern = "([^"]+)"/gm)].map((m) => m[1]);

// Cloudflare route rule: the pattern is compared with host + path + query, and
// only a trailing "*" lets extra characters (including a query) match.
function reachesWorker(address) {
  const { host, pathname, search } = new URL(address);
  const target = host + pathname + search;
  return patterns.some((pattern) =>
    pattern.endsWith("*") ? target.startsWith(pattern.slice(0, -1)) : target === pattern,
  );
}

const env = {
  ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      return new Response(`landing:${pathname}`, { headers: { "Content-Type": "text/html" } });
    },
  },
};

// What a visitor gets: the Worker when a route matches, the old Pages app otherwise.
async function visit(t, address, init) {
  const forwarded = [];
  const oldSite = new Response("old site", { status: 418, headers: { "X-Old-Site": "1" } });
  t.mock.method(globalThis, "fetch", async (request) => {
    forwarded.push(request);
    return oldSite;
  });
  const request = new Request(address, init);
  const response = reachesWorker(address) ? await worker.fetch(request, env) : await fetch(request);
  t.mock.restoreAll();
  return { request, response, forwarded, oldSite };
}

for (const [path, file] of [
  ["/", "/index.html"],
  ["/?x=1", "/index.html"],
  ["/?fbclid=test", "/index.html"],
  ["/?utm_source=meta&utm_campaign=a%20b", "/index.html"],
  ["/erp", "/erp.html"],
  ["/erp?x=1", "/erp.html"],
  ["/erp?fbclid=test", "/erp.html"],
  ["/first", "/first.html"],
  ["/first?fbclid=test", "/first.html"],
]) {
  test(`${path} opens the new page`, async (t) => {
    const { response, forwarded } = await visit(t, `https://hi-ob.com${path}`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), `landing:${file}`);
    assert.equal(forwarded.length, 0);
  });
}

test("/erp/ keeps the query when it redirects", async (t) => {
  const { response } = await visit(t, "https://hi-ob.com/erp/?fbclid=test");
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "https://hi-ob.com/erp?fbclid=test");
});

for (const path of [
  "/lead",
  "/lead?fbclid=test",
  "/privacy",
  "/terms",
  "/growth",
  "/admin",
  "/index.html",
  "/erpx",
  "/erp/unknown",
  "/firstx",
  "/first/unknown",
  "/_next/static/chunks/a.js",
  "/_next/image?url=%2Fa.png&w=64&q=75",
]) {
  test(`${path} still belongs to the old site, untouched`, async (t) => {
    const { request, response, forwarded, oldSite } = await visit(t, `https://hi-ob.com${path}`);
    assert.equal(forwarded.length, 1);
    assert.equal(forwarded[0], request);
    assert.equal(response, oldSite);
  });
}

test("form posts reach the old API unchanged", async (t) => {
  const { request, response, forwarded, oldSite } = await visit(
    t,
    "https://hi-ob.com/api/submit-lead",
    { method: "POST", body: "{}" },
  );
  assert.equal(forwarded[0], request);
  assert.equal(await forwarded[0].text(), "{}");
  assert.equal(response, oldSite);
});
