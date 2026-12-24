// 진짜 주소 이름으로 연 브라우저에서 무엇이 나가는지 본다. 바깥으로는 하나도 나가지 않는다.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { start } from "./video-server.mjs";
let site, browser;
before(async () => { site = await start(); browser = await chromium.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--autoplay-policy=no-user-gesture-required"] }); });
after(async () => { await browser?.close(); site?.close(); });
const PLAIN = `<!doctype html><html lang="ko"><title>시험 페이지</title><body style="margin:0"><a id="tel" href="tel:070-1">전화</a> <a id="kakao" href="https://open.kakao.com/o/x">카톡</a> <a id="go" href="https://hi-ob.com/first?x=1">시작</a> <a id="in" href="#">안으로</a><form><input id="name" type="text"><input id="q" type="search"></form><video id="v" muted></video><a href="#" data-cookie-settings id="again">쿠키 설정</a><div style="height:4000px"></div><script defer src="https://hi-ob.com/site/hiob-track.js"></script>`;
async function visit(address, { quiet = false, context, answer } = {}) {
  const own = context || await browser.newContext({ viewport: { width: 390, height: 800 } }), page = await own.newPage(), out = [];
  if (quiet) await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
  await page.addInitScript(() => { const s = window.setInterval; window.setInterval = (f, ms) => { if (ms === 5000) window.__tick = f; return s(f, ms); }; const nav = Location.prototype; void nav; });
  page.on("request", (q) => { const u = new URL(q.url()); out.push({ host: u.hostname, path: u.pathname, body: q.postData() || "", href: q.url() }); });
  await page.route("**/*", async (route) => { const q = route.request(), u = new URL(q.url());
    if (u.pathname === "/api/track-view") return route.fulfill({ status: 200, json: {} });
    if (u.hostname === "hi-ob.com" && /^\/($|erp$|first$|first\/ask$|site\/|favicon)/.test(u.pathname)) { const r = await site.handle(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: "https://hi-ob.com" }, body: q.postData() ?? undefined })); return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }); }
    if (/hi-ob\.com$/.test(u.hostname) && q.isNavigationRequest()) return route.fulfill({ contentType: "text/html; charset=utf-8", body: PLAIN });
    return route.abort(); });
  await page.goto(address); await page.waitForTimeout(250);
  const v = { page, own, out, outside: () => out.filter((o) => !/(^|\.)hi-ob\.com$/.test(o.host)).map((o) => o.host), notes: () => out.filter((o) => o.path === "/api/track-view").map((o) => JSON.parse(o.body)),
    asked: () => page.evaluate(() => Boolean(document.querySelector("hiob-cookies"))), press: async (said) => { await page.click(`hiob-cookies .${said}`); await page.waitForTimeout(250); },
    pixel: () => page.evaluate(() => (window.fbq?.queue || []).map((a) => [...a])), layer: () => page.evaluate(() => (window.dataLayer || []).map((d) => (d.event ? { ...d } : [...d]))) };
  if (answer) await v.press(answer);
  return v;
}
const names = (v) => v.pixel().then((p) => p.filter((a) => a[0].startsWith("track")).map((a) => a[1]));
const same = async (v, meta, layer) => { const px = (await v.pixel()).find((a) => a[1] === meta), note = v.notes().find((n) => n.eventName === meta), all = await v.layer(), g = all.find((d) => d.event === layer) ?? all.find((d) => d[0] === "event" && d[1] === layer)?.[2]; return [px?.[3].eventID, note?.eventId, g?.event_id]; };

test("before an answer, after a no, and in a browser that refuses, nothing leaves", async () => { for (const how of ["wait", "no", "quiet"]) for (const at of ["https://hi-ob.com/", "https://hi-ob.com/first", "https://studio.hi-ob.com/pricing"]) { const v = await visit(at, { quiet: how === "quiet", answer: how === "no" ? "no" : undefined }); try {
  assert.equal(await v.asked(), how === "wait", `${how} ${at}`); await v.page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await v.page.waitForTimeout(200); assert.deepEqual([v.outside(), v.notes()], [[], []], `${how} ${at}`);
} finally { await v.own.close(); } } });
test("a yes tells of the arrival once to each side under one number", async () => { const v = await visit("https://hi-ob.com/lead?utm_source=meta&fbclid=CLICK1", { answer: "yes" }); try {
  assert.deepEqual([...new Set(v.outside())].sort(), ["connect.facebook.net", "www.googletagmanager.com"]); assert.deepEqual(await names(v), ["PageView"]); assert.equal(v.notes().length, 1);
  const ids = await same(v, "PageView", "hiob_page_view"); assert.equal(new Set(ids).size, 1, ids.join()); assert.ok(ids[0]); const [n] = v.notes(); assert.match(n.fbc, /^fb\.1\.\d+\.CLICK1$/); assert.match(n.fbp, /^fb\.1\.\d+\.\d+$/); assert.equal(n.eventSourceUrl, "https://hi-ob.com/lead?utm_source=meta&fbclid=CLICK1");
} finally { await v.own.close(); } });
test("each act is told once, by its own name", async () => { const v = await visit("https://hi-ob.com/lead", { answer: "yes" }); try { const p = v.page;
  await p.evaluate(() => { document.addEventListener("click", (e) => e.preventDefault()); });
  for (let i = 0; i < 2; i++) { await p.click("#tel"); await p.click("#kakao"); await p.click("#go"); await p.fill("#q", `찾기${i}`); await p.fill("#name", `가${i}`); await p.evaluate(() => scrollTo(0, 3000)); await p.waitForTimeout(80); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(80); }
  for (let i = 0; i < 80; i++) await p.evaluate(() => window.__tick());
  await p.evaluate(() => { const v = document.getElementById("v"); Object.defineProperty(v, "paused", { value: false }); v.dispatchEvent(new Event("playing")); v.muted = false; v.dispatchEvent(new Event("playing")); v.dispatchEvent(new Event("volumechange")); });
  assert.deepEqual((await names(v)).sort(), ["BeginForm", "Contact", "Contact", "PageView", "PressStart", "ReadHalf", "ViewContent", "WatchFilm"]);
  assert.deepEqual(v.notes().map((n) => [n.eventName, n.contentName]), [["PageView", "ads"], ["Contact", "ads:phone"], ["Contact", "ads:kakao"]]);
  const g = (await v.layer()).map((d) => d.event ?? (d[0] === "event" ? d[1] : null)).filter((x) => x && x !== "gtm.js").sort(); assert.deepEqual(g, ["Contact", "begin_form", "generate", "hiob_page_view", "hiob_scroll_depth", "kakao_chat_click", "press_start", "stay_3min", "watch_film"].filter((x) => x !== "generate"));
  assert.ok(!/찾기|가0|가1/.test(JSON.stringify([await v.pixel(), await v.layer(), v.notes()])), "적은 글이 새어 나갔다");
} finally { await v.own.close(); } });
test("an order on the first-film page is told once to each side, with the contact only to our server", async () => { const v = await visit("https://hi-ob.com/first", { answer: "yes" }); try { const p = v.page;
  await p.fill("#product", "shop.kr"); await p.fill("#reach", "010-2222-3333 yes@shop.kr"); await p.check("#agree"); await p.click("#form .go"); await p.waitForSelector("#got:not([hidden])"); await p.waitForTimeout(200);
  const ids = await same(v, "Lead", "generate_lead"); assert.equal(new Set(ids).size, 1, ids.join()); const n = v.notes().find((x) => x.eventName === "Lead"); assert.equal(n.phone, "010-2222-3333"); assert.equal(n.email, "yes@shop.kr"); assert.ok(!/2222|yes@shop/.test(JSON.stringify([await v.pixel(), await v.layer()])));
} finally { await v.own.close(); } });
test("an order made before the answer is told after a yes, and never after a no", async () => { for (const said of ["yes", "no"]) { const v = await visit("https://hi-ob.com/first"); try { const p = v.page; await p.fill("#product", "shop.kr"); await p.fill("#reach", `late-${said}@shop.kr`); await p.check("#agree"); await p.click("#form .go"); await p.waitForSelector("#got:not([hidden])"); assert.deepEqual(v.notes(), []); await v.press(said); assert.deepEqual(v.notes().map((n) => n.eventName), said === "yes" ? ["PageView", "BeginForm", "Lead"].filter((x) => x !== "BeginForm") : []); } finally { await v.own.close(); } } });
test("one answer holds on every address of ours, and can be changed", async () => { const a = await visit("https://hi-ob.com/", { answer: "yes" }); try {
  for (const at of ["https://studio.hi-ob.com/pricing", "https://erp.hi-ob.com/signup"]) { const b = await visit(at, { context: a.own }); assert.equal(await b.asked(), false, at); assert.equal(b.notes().length, 1, at); await b.page.close(); }
  const [c] = (await a.own.cookies("https://erp.hi-ob.com")).filter((x) => x.name === "hiob-cookies"); assert.ok(Math.abs(c.expires - Date.now() / 1000 - 180 * 86400) < 60);
  const d = await visit("https://hi-ob.com/lead", { context: a.own }); await d.page.click("#again"); assert.equal(await d.asked(), true); await Promise.all([d.page.waitForNavigation(), d.page.click("hiob-cookies .no")]); const had = d.out.length; await d.page.waitForTimeout(300); assert.equal(d.notes().length, 1); assert.deepEqual(d.out.slice(had).filter((o) => !/hi-ob\.com$/.test(o.host)), []);
} finally { await a.own.close(); } });
test("working screens carry nothing, even when reached from inside a public page", async () => { for (const at of ["https://studio.hi-ob.com/studio", "https://erp.hi-ob.com/login", "https://hi-ob.com/admin", "https://studio.hi-ob.com/project/1?token=a"]) { const v = await visit(at); try { assert.equal(await v.asked(), false, at); assert.equal(await v.page.evaluate(() => window.fbq), undefined); } finally { await v.own.close(); } }
  const v = await visit("https://studio.hi-ob.com/pricing", { answer: "yes" }); try { await Promise.all([v.page.waitForNavigation(), v.page.evaluate(() => history.pushState({}, "", "/start"))]); assert.equal(new URL(v.page.url()).pathname, "/start"); assert.equal(await v.page.evaluate(() => window.fbq), undefined, "태그가 따라 들어갔다"); } finally { await v.own.close(); } });
test("a page reached inside a site is a new arrival", async () => { const v = await visit("https://hi-ob.com/lead", { answer: "yes" }); try { await v.page.evaluate(() => history.pushState({}, "", "/growth")); await v.page.waitForTimeout(200); await v.page.evaluate(() => history.replaceState({}, "", "/growth?x=1")); await v.page.waitForTimeout(200); assert.deepEqual(v.notes().map((n) => new URL(n.eventSourceUrl).pathname), ["/lead", "/growth"]); } finally { await v.own.close(); } });
test("an address with anything but ad tails never reaches an outside tag", async () => { const v = await visit("https://studio.hi-ob.com/studio/signup?next=/project/9&token=SECRET&utm_source=meta", { answer: "yes" }); try { assert.deepEqual(v.outside(), []); assert.equal(v.notes().length, 1); assert.ok(!/SECRET|project/.test(JSON.stringify(v.notes()))); assert.equal(v.notes()[0].eventSourceUrl, "https://studio.hi-ob.com/studio/signup?utm_source=meta"); } finally { await v.own.close(); } });
test("the two answers are the same size, fit a small phone, and move nothing", async () => { for (const width of [320, 390, 1440]) { const own = await browser.newContext({ viewport: { width, height: 700 } }), v = await visit("https://hi-ob.com/", { context: own }); try { const [y, n, box] = await Promise.all([".yes", ".no", "section"].map((q) => v.page.locator(`hiob-cookies ${q}`).boundingBox())); assert.ok(Math.abs(y.width - n.width) < 1 && Math.abs(y.height - n.height) < 1 && n.height >= 44); assert.ok(box.x >= 0 && box.x + box.width <= width && box.height < 320, JSON.stringify(box)); } finally { await own.close(); } } });
