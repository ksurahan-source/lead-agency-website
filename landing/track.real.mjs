// 진짜 Google과 Meta 파일을 받아 돌려 보고, 기록이 될 요청은 모두 가로채 센다. 인터넷이 필요해 평소 시험에는 넣지 않는다.
// 쓰기: node landing/track.real.mjs
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { start } from "./video-server.mjs";
let site, browser;
before(async () => { site = await start(); browser = await chromium.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }); });
after(async () => { await browser?.close(); site?.close(); });
const AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
async function run(address, steps) {
  const own = await browser.newContext({ viewport: { width: 1200, height: 800 }, userAgent: AGENT }), page = await own.newPage(), got = { meta: [], ga: [], server: [], urls: [] };
  await page.route("**/*", async (route) => { const q = route.request(), u = new URL(q.url()), origin = `https://${new URL(address).hostname}`, nothing = { status: 204, body: "", headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" } };
    if (u.pathname === "/api/track-view") { got.server.push(JSON.parse(q.postData()).eventName); return route.fulfill({ json: {} }); }
    if (u.hostname === "hi-ob.com") { const a = await site.handle(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: "https://hi-ob.com" }, body: q.postData() ?? undefined })); return route.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: Buffer.from(await a.arrayBuffer()) }); }
    if (/gtm\.js|gtag\/js|fbevents|signals\/(config|plugins)/.test(u.pathname)) return route.continue();
    got.urls.push(q.url() + (q.postData() || ""));
    if (/facebook\.com$/.test(u.hostname) && u.pathname.startsWith("/tr")) { const s = new URLSearchParams(u.search || q.postData() || ""); got.meta.push(s.get("ev")); return route.fulfill({ status: 200, body: "" }); }
    if (u.pathname === "/g/collect") for (const line of (q.postData() || "").split("\n")) got.ga.push(new URLSearchParams(`${u.search}&${line}`).get("en"));
    return route.fulfill(nothing); });
  await page.goto(address); await page.waitForTimeout(400); await page.click("hiob-cookies .yes"); await page.waitForTimeout(3500); await steps(page); await page.waitForTimeout(5500); await own.close();
  return got;
}
const times = (list, name) => list.filter((x) => x === name).length;
test("the real tags count an order and every act once", async () => {
  const got = await run("https://hi-ob.com/first?utm_source=meta", async (p) => { await p.fill("#product", "x.kr"); await p.fill("#reach", "typed-secret@b.kr"); await p.check("#agree"); await p.click("#form .go"); await p.waitForTimeout(400); await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); });
  for (const name of ["PageView", "BeginForm", "Lead", "ReadHalf"]) assert.equal(times(got.meta, name), 1, `Meta ${name}: ${got.meta}`);
  for (const name of ["page_view", "begin_form", "generate_lead", "scroll_depth"]) assert.equal(times(got.ga, name), 1, `Google ${name}: ${got.ga}`);
  assert.deepEqual(got.server, ["PageView", "Lead"]);
  assert.ok(!got.urls.some((u) => /typed-secret/.test(decodeURIComponent(u))), "적은 연락처가 바깥으로 나갔다");
});
