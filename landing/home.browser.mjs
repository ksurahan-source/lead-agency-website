// 새 홈을 진짜 크롬에서 끝까지 눌러 본다. 모델만 가짜다. SHOTS=폴더면 사진을 남긴다.
import run, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { start } from "./video-server.mjs";
const CHROME = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
const GOOD = { name: "손만두", lines: [
  { hook: "만두는 점심때 사러 가지 마세요.", feel: "들렀다가 빈손으로 나온 날 있으시잖아요.", answer: "새벽에 피를 민 손만두, 오전에 챙겨 두세요." },
  { hook: "어제도 만두집 앞에서 돌아서셨죠?", feel: "늦게 가면 늘 다 팔리고 없잖아요.", answer: "오늘은 오전에 들러 손만두부터 담아 가세요." },
  { hook: "이 만두피, 언제 밀었을까요?", feel: "다들 자는 시간에 불부터 켜거든요.", answer: "새벽에 민 피로 빚은 손만두, 한 팩 맛보세요." }] };
const WORDS = "부천에서 손만두 팔아요. 새벽에 피를 직접 밀어요";
// PART=0..PARTS-1 로 나눠 동시에 돌린다. ONLY=이름 이면 그 시험만.
const PARTS = Number(process.env.PARTS || 1), PART = Number(process.env.PART || 0), ONLY = process.env.ONLY; let turnOf = 0;
const test = (name, fn) => { if (ONLY ? name.includes(ONLY) : turnOf++ % PARTS === PART) run(name, fn); };
let site, browser;
before(async () => { site = await start(); browser = await chromium.launch({ executablePath: CHROME }); });
after(async () => { await browser?.close(); site?.close(); });
async function open(size = [1440, 900], more = {}, path = "/") {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale: "ko-KR", ...more }), page = await context.newPage();
  page.wrong = []; page.on("pageerror", (e) => page.wrong.push(e.message)); page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && page.wrong.push(m.text()));
  await page.goto(site.origin + path); return page;
}
const done = async (page) => { assert.deepEqual(page.wrong, []); await page.context().close(); };
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
const inside = (page, sel) => page.locator(sel).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }));

for (const size of [[1440, 900], [1280, 720], [390, 780], [320, 568]]) test(`H1 the first screen lets you try at ${size}`, async () => {
  const page = await open(size); await shot(page, `first-${size[0]}`);
  assert.deepEqual(await inside(page, "#what, #ask .go"), [true, true]);
  if (size[0] > 320) assert.deepEqual(await inside(page, "#kinds button"), [true, true, true, true]);
  assert.equal(await page.locator("#ask .go").evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(240, 106, 67)");
  await done(page);
});
for (const size of [[1440, 900], [390, 780]]) test(`H2 a kind of shop answers at once without the server at ${size}`, async () => {
  const page = await open(size), calls = []; page.on("request", (r) => r.method() === "POST" && calls.push(r.url()));
  await page.getByRole("button", { name: "식당" }).click();
  assert.equal(await page.locator("#picks button").count(), 3); assert.match(await page.locator("#kind").textContent(), /국밥집.*예시/);
  await page.locator("#picks button").nth(1).click(); assert.match(await page.locator("#lit").textContent(), /뚝배기.*점심시간.*두 시에/s);
  assert.equal(await page.locator("#next").isVisible(), false, "남의 예시로 맡기라고 하지 않는다"); assert.ok(await page.locator("#what").isVisible());
  await page.waitForTimeout(2400); await shot(page, `kind-${size[0]}`);
  if (size[0] > 860) assert.ok(await page.locator("#lit p").nth(2).evaluate((e) => { const r = e.getBoundingClientRect(), a = document.querySelector(".arch").getBoundingClientRect(); return getComputedStyle(e).opacity === "1" && r.bottom <= a.bottom && r.top >= a.top; }));
  else assert.ok(await page.locator('#picks [aria-pressed="true"] .rest').isVisible());
  assert.deepEqual(calls, []); await done(page);
});
for (const size of [[1440, 900], [390, 780]]) test(`H3 H5 my own words become openings and go along to the order at ${size}`, async () => {
  site.state.says = () => GOOD; const page = await open(size);
  await page.locator("#what").fill(WORDS); await page.keyboard.press("Enter");
  await page.locator("#next").waitFor(); await page.locator('#picks[aria-busy="false"]').waitFor(); assert.equal(await page.locator("#picks button").count(), 3);
  assert.equal(await page.evaluate(() => document.activeElement.id), "h");
  await page.locator("#picks button").nth(2).click(); await page.waitForTimeout(2400); await shot(page, `mine-${size[0]}`);
  await page.locator("#take").click(); await page.waitForURL(/\/first#order/);
  assert.equal(await page.locator("#product").inputValue(), WORDS); assert.match(await page.locator("#carried").textContent(), /이 만두피, 언제 밀었을까요/); await shot(page, `order-${size[0]}`);
  await page.locator("#reach").fill("010-1234-5678"); await page.locator("#agree").check(); await page.locator("#form .go").click(); await page.locator("#got").waitFor();
  assert.match(site.rows().at(-1).inquiry, /고른 첫마디: 이 만두피, 언제 밀었을까요\?/); assert.equal(await page.evaluate(() => sessionStorage.getItem("hiob-carry")), null);
  await done(page);
});
test("H4 a failure tells what to do and keeps what was typed", async () => {
  const page = await open(); site.state.says = () => { throw new Error("down"); };
  await page.locator("#what").fill(`${WORDS} 냉동도 돼요`); await page.locator("#ask .go").click(); await page.locator("#what-e a").waitFor(); await shot(page, "error");
  assert.match(await page.locator("#what-e").textContent(), /그대로/); assert.equal(await page.locator("#what").inputValue(), `${WORDS} 냉동도 돼요`);
  await page.locator("#what-e a").click(); await page.waitForURL(/first#order/); assert.match(await page.locator("#product").inputValue(), /냉동도/); await done(page);
});
test("H4 nothing typed, too little typed, a broken line and a slow answer", async () => {
  const page = await open(); await page.locator("#ask .go").click(); assert.match(await page.locator("#what-e").textContent(), /한 줄로/); assert.equal(await page.evaluate(() => document.activeElement.id), "what");
  await page.locator("#what").fill("만두"); assert.equal(await page.locator("#what-e").textContent(), ""); await page.locator("#ask .go").click(); await page.waitForFunction(() => /조금만 더/.test(document.getElementById("what-e").textContent));
  await page.route("**/lines", (r) => r.abort()); await page.locator("#what").fill(WORDS); await page.locator("#ask .go").click(); await page.waitForFunction(() => /끊겼어요/.test(document.getElementById("what-e").textContent)); assert.equal(await page.locator("#ask .go").isEnabled(), true);
  await done(page);
  const slow = await open([1440, 900]); await slow.context().addInitScript(() => { window.LINES_WAIT = 300; }); await slow.reload(); await slow.route("**/lines", () => {}); await slow.locator("#what").fill(WORDS); await slow.locator("#ask .go").click(); assert.equal(await slow.locator("#ask .go").textContent(), "쓰는 중"); await shot(slow, "busy"); await slow.waitForFunction(() => document.getElementById("what-e").textContent); await done(slow);
});
test("H4 changing my mind while it writes does not bring the old answer back", async () => {
  let free; site.state.says = () => new Promise((ok) => { free = () => ok(GOOD); }); const page = await open();
  await page.locator("#what").fill(`${WORDS} 고기만두도 있어요`); await page.locator("#ask .go").click(); await page.locator(".busy").waitFor();
  await page.getByRole("button", { name: "잼" }).click(); free(); await page.waitForTimeout(300); assert.match(await page.locator("#kind").textContent(), /딸기잼/); assert.equal(await page.locator("#ask .go").isEnabled(), true); await done(page);
});
test("H8 old links to the film page still arrive", async () => { const page = await open([1440, 900], {}, "/#workflow"); await page.waitForURL(/\/studio#workflow$/); assert.ok(await page.locator("#workflow").isVisible()); await done(page); });
for (const size of [[1440, 900], [768, 1024], [390, 780], [320, 568]]) test(`H9 nothing spills, everything can be pressed and read at ${size}`, async () => {
  const page = await open(size);
  const check = () => page.evaluate(() => {
    const bad = []; if (document.documentElement.scrollWidth > innerWidth) bad.push(`spill ${document.documentElement.scrollWidth}`);
    for (const e of document.querySelectorAll("a,button,summary,textarea")) { const r = e.getBoundingClientRect(); if (r.width && r.height && !e.closest(".footer-biz") && !e.matches(".skip") && (r.height < 43.5 || r.width < 43.5)) bad.push(`small ${e.textContent.trim().slice(0, 20)} ${r.width | 0}x${r.height | 0}`); }
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }, rgb = (s) => s.match(/[\d.]+/g).map(Number);
    for (const e of document.querySelectorAll("p,li,h1,h2,h3,a,button,summary,small,span,label,b,i")) {
      if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length || e.closest(".door,.end,.skip,#play")) continue;
      const s = getComputedStyle(e); if (parseFloat(s.fontSize) < 14) bad.push(`tiny ${e.textContent.trim().slice(0, 20)}`);
      let p = e, back = [0, 0, 0, 0]; while (p && !(back[3] ?? 1)) { back = rgb(getComputedStyle(p).backgroundColor); p = p.parentElement; }
      const a = lum(rgb(s.color).slice(0, 3)), b = lum(back.slice(0, 3)), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (ratio < 4.5) bad.push(`faint ${ratio.toFixed(2)} ${e.textContent.trim().slice(0, 20)}`);
    } return bad; });
  assert.deepEqual(await check(), []); await page.getByRole("button", { name: "화장품" }).click(); assert.deepEqual(await check(), []);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; document.body.style.fontSize = "200%"; }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "글자 두 배"); await done(page);
});
test("H9 the keyboard alone goes from the top to the order", async () => {
  site.state.says = () => GOOD; const page = await open([1440, 900]); await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => document.activeElement.className), "skip");
  for (let i = 0; i < 20 && (await page.evaluate(() => document.activeElement.id)) !== "what"; i += 1) await page.keyboard.press("Tab");
  await page.keyboard.type(WORDS); await page.keyboard.press("Enter"); await page.locator("#next").waitFor(); await page.locator('#picks[aria-busy="false"]').waitFor(); await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter"); assert.match(await page.locator("#lit").textContent(), /돌아서셨죠/);
  for (let i = 0; i < 5; i += 1) await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => document.activeElement.id), "take"); await done(page);
});
test("H9 the phone menu opens, closes and leads out", async () => { const page = await open([390, 780]); await page.locator(".menu summary").click(); assert.ok(await page.locator(".menu").getByRole("link", { name: "직접 만들기" }).isVisible()); await shot(page, "menu"); await page.keyboard.press("Escape"); assert.equal(await page.locator(".menu").getAttribute("open"), null); await done(page); });
test("H9 less motion shows every word at once and plays nothing", async () => { const page = await open([1440, 900], { reducedMotion: "reduce" }); await page.waitForTimeout(400); assert.equal(await page.locator("#loop").evaluate((v) => v.paused), true); await page.getByRole("button", { name: "잼" }).click(); assert.deepEqual(await page.locator("#lit p").evaluateAll((a) => a.map((e) => getComputedStyle(e).opacity)), ["1", "1", "1"]); await done(page); });
test("H10 the page is light and does not jump", async () => {
  const page = await open([390, 780]); await page.evaluate(() => { window.jump = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.jump += e.value; }).observe({ type: "layout-shift", buffered: true }); }); await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } }); assert.ok((await page.evaluate(() => window.jump)) < 0.05); await done(page);
});
test("the finished film plays with sound only when asked", async () => { const page = await open([1440, 900]); assert.equal(await page.locator("#film").getAttribute("src"), null); await page.locator("#play").click(); await page.waitForFunction(() => document.getElementById("film").currentTime > 0.3); assert.equal(await page.locator("#film").evaluate((v) => v.muted), false); await page.locator("#play").click(); await page.waitForFunction(() => document.getElementById("play").textContent === "이어서 보기"); await done(page); });
test("without scripts the page still leads to an order", async () => { const page = await open([390, 780], { javaScriptEnabled: false }); await page.locator("#ask .go").click(); assert.match(page.url(), /\/first/); await page.context().close(); });
// 1차 개선
test("the first opening shows while the others are still being written", async () => {
  site.state.says = () => GOOD; site.state.slow = 1200; const page = await open([390, 780]);
  await page.locator("#what").fill(`${WORDS} 하나씩`); await page.locator("#ask .go").click(); await page.locator("#picks button").first().waitFor(); assert.equal(await page.locator("#picks .wait").count(), 2); await shot(page, "partly");
  await page.locator("#picks button").nth(1).click(); await page.waitForFunction(() => document.querySelectorAll("#picks button").length === 3 && !document.querySelector("#picks .wait")); site.state.slow = 0;
  await page.waitForTimeout(200); assert.match(await page.locator("#lit").textContent(), /돌아서셨죠/, "고른 말을 바꾸지 않는다"); await done(page);
});
test("another round, a copy, and the old lines when a round fails", async () => {
  site.state.says = () => GOOD; const page = await open([1440, 900], { permissions: ["clipboard-read", "clipboard-write"] }); await page.locator("#what").fill(`${WORDS} 또`); await page.locator("#ask .go").click(); await page.locator("#more").waitFor();
  await page.locator("#copy").click(); assert.match(await page.evaluate(() => navigator.clipboard.readText()), /사러 가지 마세요\.\n.*\n.*챙겨/);
  const other = { name: "손만두", lines: GOOD.lines.map((l) => ({ ...l, hook: l.hook.replace("만두", "손만두") })) }; site.state.says = () => other; await page.locator("#more").click(); await page.waitForFunction(() => /^손만두는/.test(document.querySelector("#picks b")?.textContent ?? "")); await page.locator('#picks[aria-busy="false"]').waitFor();
  site.state.says = () => { throw new Error("down"); }; await page.locator("#more").click(); await page.waitForFunction(() => /그대로/.test(document.getElementById("lead").textContent)); assert.equal(await page.locator("#picks button").count(), 3); assert.match(await page.locator("#picks b").first().textContent(), /^손만두는/); await done(page);
});
test("going to the order and back keeps what was written", async () => {
  site.state.says = () => GOOD; const page = await open([390, 780]); await page.locator("#what").fill(`${WORDS} 뒤로`); await page.locator("#ask .go").click(); await page.locator("#more").waitFor(); await page.locator('#picks[aria-busy="false"]').waitFor(); await page.locator("#picks button").nth(1).click(); await page.locator("#take").click(); await page.waitForURL(/first#order/); await page.goBack(); await page.waitForURL((u) => u.pathname === "/");
  await page.locator("#picks button").nth(2).waitFor(); assert.match(await page.locator('#picks [aria-pressed="true"]').textContent(), /돌아서셨죠/); await page.reload(); assert.equal(await page.locator("#picks button").count(), 3); await page.locator("#again").click(); await page.reload(); assert.equal(await page.locator("#picks").isVisible(), false); await done(page);
});
test("a blocked address leaves room to write the next words", async () => {
  const page = await open(); await page.route("**/lines", (r) => r.fulfill({ status: 200, contentType: "application/x-ndjson", body: `${JSON.stringify({ error: { code: "words", say: "네이버는 막아 둡니다. 한 줄만 이어서 적어 주세요." } })}\n` }));
  await page.locator("#what").fill("https://smartstore.naver.com/jam"); await page.locator("#ask .go").click(); await page.waitForFunction(() => /네이버/.test(document.getElementById("what-e").textContent)); await page.keyboard.type("수제 딸기잼"); assert.equal(await page.locator("#what").inputValue(), "https://smartstore.naver.com/jam\n수제 딸기잼"); assert.ok((await page.locator("#what").boundingBox()).height > 60); await shot(page, "blocked"); await done(page);
});
const write = async (page, words, says = GOOD) => { site.state.says = () => says; await page.locator("#what").fill(words); await page.locator("#ask .go").click(); await page.locator("#next").waitFor(); await page.locator('#picks[aria-busy="false"]').waitFor(); };
test("an old opening never goes with another shop", async () => {
  const page = await open([390, 780]); await write(page, `${WORDS} 섞임`); await page.locator("#picks button").nth(1).click(); await page.locator("#again").click(); assert.match(await page.locator("#what").inputValue(), /섞임/);
  await page.locator("#what").fill("전주에서 비빔밥 팔아요. 나물을 매일 무쳐요"); await page.locator("#price .go").click(); await page.waitForURL(/first#order/); assert.equal(await page.locator("#product").inputValue(), "전주에서 비빔밥 팔아요. 나물을 매일 무쳐요"); assert.doesNotMatch(await page.locator("#carried").textContent(), /고르신/); await done(page);
  const two = await open([1440, 900]); await write(two, `${WORDS} 섞임`); await two.locator("#take").click(); await two.waitForURL(/first#order/); await two.locator("#product").fill("https://shoes.kr/9"); assert.equal(await two.locator("#carried").isVisible(), false);
  await two.locator("#reach").fill("010-1111-2222"); await two.locator("#agree").check(); await two.locator("#form .go").click(); await two.locator("#got").waitFor(); assert.doesNotMatch(site.rows().at(-1).inquiry, /고른 첫마디/); await done(two);
});
test("coming back, picking another and going again takes the new one", async () => {
  const page = await open([1440, 900]); await write(page, `${WORDS} 바꿈`); await page.locator("#take").click(); await page.waitForURL(/first#order/); await page.goBack(); await page.locator("#picks button").nth(2).click(); await page.goForward(); await page.waitForURL(/first#order/); await page.waitForFunction(() => /언제 밀었을까요/.test(document.getElementById("carried").textContent)); await done(page);
});
for (const size of [[390, 780], [360, 640], [320, 568]]) test(`on a phone the answer, the button and the price are in sight at ${size}`, async () => {
  const long = { name: "손만두", lines: ["점심때 줄 서서 사러 가지 마시고 전날 미리요", "퇴근하고 들렀다가 빈손으로 돌아선 적 있으시죠", "누가 언제 밀었는지 물어본 적 있으세요, 혹시"].map((hook) => ({ hook: `만두는 ${hook}`, feel: "들렀다가 빈손으로 나온 날이 여러 번이셨을 거고, 그때마다 허탈하셨을 거예요 그렇죠", answer: "새벽에 피를 직접 민 손만두를 오전에 들러 넉넉히 챙겨 두시고 저녁에 편하게 쪄 드셔 보세요 꼭요" })) };
  const page = await open(size); await write(page, `${WORDS} 긴 말 ${size[0]}`, long); await page.waitForTimeout(500); await shot(page, `phone-${size[0]}`);
  const seen = await page.evaluate(() => { const box = (e) => e.getBoundingClientRect(), go = box(document.getElementById("take")), price = box(document.querySelector("#next p")); return { go: go.top >= 0 && go.bottom <= innerHeight, price: price.top >= 0 && price.bottom <= innerHeight, spill: document.documentElement.scrollWidth > innerWidth }; }); assert.deepEqual(seen, { go: true, price: true, spill: false });
  await page.locator("#picks button").last().click(); await page.waitForTimeout(100); const rest = await page.locator('#picks [aria-pressed="true"] .rest').evaluate((e) => { const r = e.getBoundingClientRect(); return r.height > 20 && r.top < innerHeight; }); assert.ok(rest); assert.ok(await page.locator("#lit p").first().evaluate((e) => { const r = e.getBoundingClientRect(), a = document.querySelector(".arch").getBoundingClientRect(); return r.bottom <= a.bottom && r.top >= a.top; }), "문 안에 들어간다"); await done(page);
});
test("while it writes, a phone shows what is happening", async () => { site.state.says = () => new Promise((ok) => setTimeout(() => ok(GOOD), 900)); const page = await open([390, 780]); await page.locator("#what").fill(`${WORDS} 기다림`); await page.locator("#ask .go").click(); await page.waitForTimeout(400); await shot(page, "waiting"); assert.deepEqual(await inside(page, ".arch"), [true]); await page.locator("#next").waitFor(); await done(page); });
test("trying a kind does not move the box I am about to type in", async () => { for (const size of [[1440, 900], [390, 780]]) { const page = await open(size), top = () => page.locator("#what").evaluate((e) => e.getBoundingClientRect().top + scrollY); const before = await top(); await page.getByRole("button", { name: "학원" }).click(); assert.equal(await top(), before); await done(page); } });
// 2차 개선
test("on a touch phone the script is handed to the phone's own share sheet", async () => {
  const page = await open([390, 780], { hasTouch: true, isMobile: true }); await page.context().addInitScript(() => { navigator.share = async (d) => { window.sent = d.text; }; }); await page.reload(); await write(page, `${WORDS} 보내기`); assert.equal(await page.locator("#copy").textContent(), "대본 보내기"); await page.locator("#copy").click(); assert.match(await page.evaluate(() => window.sent), /사러 가지 마세요\.\n/); await done(page);
});
test("a film nobody sees does not run", async () => { const page = await open([1440, 900]); await page.waitForFunction(() => document.getElementById("loop").currentTime > 0.2); await page.locator("footer").scrollIntoViewIfNeeded(); await page.waitForFunction(() => document.getElementById("loop").paused); await page.evaluate(() => scrollTo(0, 0)); await page.waitForFunction(() => !document.getElementById("loop").paused); await done(page); });
test("what I typed goes nowhere but to the writer and the order", async () => {
  const page = await open([1440, 900]), out = []; page.on("request", (r) => out.push([new URL(r.url()).pathname + new URL(r.url()).search, r.postData() ?? ""])); await write(page, `${WORDS} 비밀말`); await page.locator("#take").click(); await page.waitForURL(/first#order/); await page.waitForTimeout(300);
  assert.deepEqual([...new Set(out.filter(([u, b]) => decodeURIComponent(u + b).includes("비밀말")).map(([u]) => u))], ["/lines"]); await done(page);
});
test("on a slow phone the words are painted soon", async () => {
  const page = await open([390, 780], {}, "/erp"), cdp = await page.context().newCDPSession(page); await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(`${site.origin}/`); const t = await page.evaluate(() => new Promise((ok) => { let lcp = 0, what = ""; new PerformanceObserver((l) => { for (const e of l.getEntries()) { lcp = e.startTime; what = e.element?.id || e.element?.tagName; } }).observe({ type: "largest-contentful-paint", buffered: true }); setTimeout(() => ok({ fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime | 0, lcp: lcp | 0, what }), 2500); })); console.log("느린 휴대폰", JSON.stringify(t)); assert.ok(t.fcp < 2500 && t.lcp < 3500, JSON.stringify(t)); await done(page);
});
// 마지막 개선
test("a shop address and the words after it reach the order as two things", async () => { const page = await open([390, 780]); await page.locator("#what").fill("https://smartstore.naver.com/jam/products/123\n수제 딸기잼 팔아요"); await page.locator("#price .go").click(); await page.waitForURL(/first#order/); assert.equal(await page.locator("#product").inputValue(), "https://smartstore.naver.com/jam/products/123 수제 딸기잼 팔아요"); await done(page); });
test("a phone sees other shops' first lines at the door, and typing is never disturbed", async () => {
  const page = await open([390, 780]); assert.match(await page.locator("#lit").textContent(), /딸기잼/); await page.waitForFunction(() => /세럼/.test(document.getElementById("lit").textContent)); await shot(page, "tease"); assert.equal(await page.locator("#loop").evaluate((v) => v.paused), true);
  await page.getByRole("button", { name: "학원" }).click(); await page.waitForTimeout(3600); assert.match(await page.locator("#lit").textContent(), /필라테스/, "고른 뒤에는 바뀌지 않는다"); await done(page);
});
test("a phone held sideways is not covered by the order bar", async () => { const page = await open([844, 390]); await write(page, `${WORDS} 가로`); assert.equal(await page.locator("#next").evaluate((e) => getComputedStyle(e).position), "static"); await done(page); });
test("leaving while it still writes keeps what was already shown", async () => { site.state.says = () => GOOD; site.state.slow = 700; const page = await open([1440, 900]); await page.locator("#what").fill(`${WORDS} 중간에`); await page.locator("#ask .go").click(); await page.locator("#picks button").first().waitFor(); await page.locator("#take").click(); await page.waitForURL(/first#order/); site.state.slow = 0; await page.goBack(); await page.locator("#picks button").first().waitFor(); await done(page); });
test("openings are counted by number only", async () => { const d = site.days(); assert.ok(d.open > 5 && d.asked >= 3 && d.made >= 1, JSON.stringify(d)); });
