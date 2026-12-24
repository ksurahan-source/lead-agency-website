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
  const own = await browser.newContext({ viewport: { width: 1200, height: 800 }, userAgent: AGENT }), page = await own.newPage(), got = { meta: [], ga: [], server: [], told: [], urls: [], hosts: new Set() };
  await page.route("**/*", async (route) => { const q = route.request(), u = new URL(q.url()), origin = `https://${new URL(address).hostname}`, nothing = { status: 204, body: "", headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" } };
    if (u.pathname === "/api/track-view") { const told = JSON.parse(q.postData()); got.server.push(told.eventName); got.told.push(q.postData()); return route.fulfill({ json: {} }); }
    if (q.isNavigationRequest() && !q.frame().parentFrame() && page_of[u.hostname + u.pathname]) return route.fulfill({ contentType: "text/html", headers: page_of[u.hostname + u.pathname].headers ?? {}, body: page_of[u.hostname + u.pathname].body });
    if (u.hostname === "hi-ob.com" || u.hostname === "tags.hi-ob.com") { const a = await site.handle(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: "https://hi-ob.com" }, body: q.postData() ?? undefined })); return route.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: Buffer.from(await a.arrayBuffer()) }); }
    if (/gtm\.js|gtag\/js|fbevents|signals\/(config|plugins)/.test(u.pathname)) return route.continue();
    got.urls.push(q.url() + (q.postData() || "")); got.hosts.add(u.hostname);
    if (/facebook\.com$/.test(u.hostname) && u.pathname.startsWith("/tr")) { const s = new URLSearchParams(u.search || q.postData() || ""); got.meta.push(s.get("ev")); return route.fulfill({ status: 200, body: "" }); }
    if (u.pathname === "/g/collect") for (const line of (q.postData() || "").split("\n")) got.ga.push(new URLSearchParams(`${u.search}&${line}`).get("en"));
    return route.fulfill(nothing); });
  await page.goto(address); await page.waitForTimeout(400); await page.click("hiob-cookies .yes"); await page.waitForTimeout(3500); await steps(page); await page.waitForTimeout(5500); await own.close();
  // 픽셀 설정에 누군가 걸어 둔 중계 서버처럼, 모르는 곳으로는 아무것도 가지 않아야 한다.
  for (const h of got.hosts) assert.match(h, /(^|\.)(facebook\.com|facebook\.net|google\.com|google\.co\.kr|google-analytics\.com|googletagmanager\.com|doubleclick\.net|googleadservices\.com)$|^server-side-tagging-6hc6hrukiq-uc\.a\.run\.app$/, `모르는 곳: ${h}`);
  return got;
}
// 옛 접수 폼과 가입 페이지를 닮은 페이지. 바깥 태그가 가장 욕심내는 이메일, 비밀번호, 전화 칸이 있다.
const FORM = `<!doctype html><title>가입</title><body style="min-height:3000px"><form onsubmit="event.preventDefault()"><input id=mail type=email name=email><input id=pw type=password name=password autocomplete=new-password><input id=phone type=tel name=phone><button id=send>보내기</button></form><script src="https://hi-ob.com/site/hiob-track.js"></script>`;
const STUDIO_POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' https://hi-ob.com/site/hiob-track.js; style-src 'self' 'unsafe-inline'; connect-src 'self' https:; frame-src 'self' https://tags.hi-ob.com; frame-ancestors 'none'; form-action 'self'";
const page_of = { "hi-ob.com/lead": { body: FORM }, "studio.hi-ob.com/studio/signup": { body: FORM, headers: { "content-security-policy": STUDIO_POLICY } } };
const times = (list, name) => list.filter((x) => x === name).length;
test("the real tags count an order and every act once", async () => {
  const got = await run("https://hi-ob.com/first?utm_source=meta", async (p) => { await p.fill("#product", "x.kr"); await p.fill("#reach", "typed-secret@b.kr"); await p.check("#agree"); await p.click("#form .go"); await p.waitForTimeout(400); await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); });
  for (const name of ["PageView", "BeginForm", "Lead", "ViewContent"]) assert.equal(times(got.meta, name), 1, `Meta ${name}: ${got.meta}`);
  for (const name of ["page_view", "begin_form", "generate_lead", "scroll_depth"]) assert.equal(times(got.ga, name), 1, `Google ${name}: ${got.ga}`);
  assert.deepEqual(got.server, ["PageView", "Lead"]);
  assert.equal(times(got.ga, "scroll"), 0, "읽지 않은 손님을 끝까지 읽었다고 셌다");
  assert.ok(!got.urls.some((u) => /typed-secret/.test(decodeURIComponent(u))), "적은 연락처가 바깥으로 나갔다");
});
const SECRETS = ["private-typed@b.kr", "hunter2-typed", "01099998888", "TOKEN-IN-LINK", "leak@b.kr"];
const { createHash } = await import("node:crypto");
const traces = SECRETS.flatMap((s) => [s, encodeURIComponent(s), ...["sha256", "md5", "sha1"].flatMap((h) => { const d = createHash(h).update(s).digest(); return [d.toString("hex"), d.toString("base64url")]; })]).concat(createHash("sha256").update("821099998888").digest("hex"));
for (const at of ["https://hi-ob.com/lead", "https://studio.hi-ob.com/studio/signup"]) test(`the real tags never learn what is typed or hidden in the address on ${at}`, async () => {
  const got = await run(`${at}?utm_source=meta&token=TOKEN-IN-LINK&email=leak@b.kr`, async (p) => { await p.fill("#mail", SECRETS[0]); await p.fill("#pw", SECRETS[1]); await p.fill("#phone", SECRETS[2]); await p.click("#send"); await p.evaluate(() => { history.pushState({}, "", `${location.pathname}?utm_source=meta&code=TOKEN-IN-LINK`); scrollTo(0, 9999); }); });
  assert.equal(times(got.meta, "PageView"), 1, `${got.meta}`); assert.equal(times(got.ga, "page_view"), 1, `${got.ga}`); assert.equal(times(got.ga, "form_start"), 0, `${got.ga}`); assert.ok(!got.meta.some((m) => /Subscribed|Button|Auto/i.test(m ?? "")), `${got.meta}`);
  const all = [...got.urls, ...got.told].join("\n"), plain = all + decodeURIComponent(all.replace(/%(?![0-9a-f]{2})/gi, "%25")); for (const t of traces) assert.ok(!plain.toLowerCase().includes(t.toLowerCase()), `새어 나간 것: ${t}`);
});
