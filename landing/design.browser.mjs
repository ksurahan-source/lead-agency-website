import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const origin = process.env.LANDING_ORIGIN || "http://127.0.0.1:8798";
const orange = "rgb(240, 106, 67)";
let browser;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
before(async () => { browser = await chromium.launch({ executablePath }); });
after(async () => { await browser?.close(); });

async function checkFilmPlacement(page, header) {
  const frame = await page.locator(".film-viewport").boundingBox();
  const heading = await page.locator(header).boundingBox();
  const controls = await page.locator(".cinema-bottom").boundingBox();
  assert.ok(frame.y >= heading.y + heading.height + 4, "film clears the heading");
  assert.ok(frame.y + frame.height <= controls.y - 4, "film clears playback controls");
}

for (const [width, height] of [[320, 568], [375, 667], [768, 1024], [1440, 900]]) {
  test(`studio fits the film, reading copy and controls at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(`${origin}/studio`);
      await page.locator(".cinema-stage[data-progress]").waitFor();
      await checkFilmPlacement(page, ".intro-copy");
      assert.ok(await page.getByRole("link", { name: "로그인" }).isVisible());
      const problems = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth) issues.push("horizontal scroll");
        for (const el of document.querySelectorAll(".nav a,.cinema-stage button,.stage-cta,.text-link")) {
          const { width, height } = el.getBoundingClientRect();
          if (width && height && (width < 44 || height < 44)) issues.push(el.textContent.trim());
        }
        for (const el of document.querySelectorAll(".manifesto p,.refine-copy > p,.faq details p")) {
          if (parseFloat(getComputedStyle(el).fontSize) < 16) issues.push("small body copy");
        }
        return issues;
      });
      assert.deepEqual(problems, []);
      const startLinks = page.getByRole("link").and(page.locator('a[href="https://studio.hi-ob.com/start"]'));
      const emphasized = () => startLinks.evaluateAll((links, orange) => links.filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width && box.height && box.bottom > 0 && box.top < innerHeight &&
          getComputedStyle(el).backgroundColor === orange;
      }).length, orange);
      assert.equal(await emphasized(), 1);
      await page.getByRole("button", { name: /05.*완성/ }).click();
      await page.locator('.cinema-stage[data-chapter="4"]').waitFor();
      await checkFilmPlacement(page, ".stage-cta");
      assert.equal(await emphasized(), 1);
      await page.locator("#start .button").scrollIntoViewIfNeeded();
      assert.equal(await emphasized(), 1);
    } finally { await page.close(); }
  });
}

test("reduced motion keeps the film controls and keyboard return path", async () => {
  const page = await browser.newPage({ viewport: {width: 375, height: 667}, reducedMotion: "reduce" });
  try {
    await page.goto(`${origin}/studio`);
    await page.locator("html.reduced-motion").waitFor();
    await checkFilmPlacement(page, ".intro-copy");
    const watch = page.getByRole("button", { name: /소리 켜고/ });
    await watch.focus();
    await page.keyboard.press("Enter");
    assert.ok(await page.getByRole("dialog").isVisible());
    await page.keyboard.press("Escape");
    assert.equal(await watch.evaluate(el => el === document.activeElement), true);
    assert.ok(await page.locator(".accessible-story").evaluate(el => el.offsetHeight > 100));
  } finally { await page.close(); }
});

for (const width of [320, 375, 768, 1440]) {
  test(`online connection guidance uses the same rail and exposes real destinations at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await page.goto(`${origin}/studio`);
      const section = page.locator("#workflow");
      const link = page.locator('header nav a[href="#workflow"]');
      assert.equal(await link.count(), 1, "connection information is reachable from the first screen");
      await link.focus();
      await page.keyboard.press("Enter");
      assert.equal(new URL(page.url()).hash, "#workflow");
      const connect = section.getByRole("link", { name: "Studio에서 연결 관리" });
      const api = section.getByRole("link", { name: "릴리스 정보 보기 (JSON)" });
      assert.equal(await connect.getAttribute("href"), "https://studio.hi-ob.com/mcp");
      assert.equal(await api.getAttribute("href"), "https://studio.hi-ob.com/api/mcp/install");
      assert.equal(await section.locator('a.button').count(), 1);
      assert.equal(await page.locator('main a[href="/help/install"]').count(), 0);
      const geometry = await section.evaluate(el => {
        const heading = el.querySelector("h2");
        const routes = el.querySelector(".connection-routes");
        const rect = routes.getBoundingClientRect(), h = heading.getBoundingClientRect();
        const hero = document.querySelector(".intro-copy h1").getBoundingClientRect();
        return { background: getComputedStyle(el).backgroundColor,
          railOffset: Math.abs(h.x - hero.x), columnGap: rect.x - h.right,
          rowGap: rect.top - h.bottom, overflow: document.documentElement.scrollWidth - innerWidth,
          readingWidth: el.querySelector("p").getBoundingClientRect().width };
      });
      assert.equal(geometry.background, "rgb(248, 247, 243)");
      assert.ok(geometry.railOffset <= 2, "hero and content share the same left edge");
      assert.ok(geometry.readingWidth <= 620, "reading line is bounded");
      assert.equal(geometry.overflow, 0);
      if (width >= 900) assert.ok(geometry.columnGap >= 24, "routes sit beside the introduction");
      else assert.ok(geometry.rowGap >= 16, "routes follow the introduction on small screens");
    } finally { await page.close(); }
  });
}

for (const [width, height] of [[320, 568], [375, 812], [1440, 900]]) {
  test(`the opening film has room and the reading sections are usable at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(`${origin}/studio`);
      await page.locator(".cinema-stage[data-progress]").waitFor();
      const frame = await page.locator(".film-viewport").boundingBox();
      await checkFilmPlacement(page, ".intro-copy");
      const minFraction = width === 320 ? 0.67 : width === 375 ? 0.82 : 0.6;
      assert.ok(frame.width >= width * minFraction, `opening film is ${frame.width}px wide`);
      await page.getByRole("button", { name: /제작 흐름.*30초/ }).focus();
      await page.keyboard.press("Enter");
      assert.ok(await page.getByRole("dialog").isVisible());
      await page.keyboard.press("Escape");
      await page.locator(".film-watch:focus").waitFor();

      const faq = page.getByRole("region", { name: "자주 묻는 질문" });
      assert.equal(await faq.count(), 1);
      assert.equal(await faq.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(248, 247, 243)");
      const firstQuestion = faq.locator("summary").first();
      await firstQuestion.focus();
      await page.keyboard.press("Enter");
      assert.ok(await faq.locator("details[open] p").first().evaluate(el =>
        getComputedStyle(el).fontSize === "16px" && el.getBoundingClientRect().width <= 620));
      const footer = page.getByRole("contentinfo").getByRole("navigation", { name: "하단 메뉴" });
      const links = await footer.getByRole("link").all();
      assert.equal(links.length, 6);
      for (const link of links) {
        const box = await link.boundingBox();
        assert.ok(box.height >= 44 && box.width >= 44);
        assert.ok(await link.evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 14));
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await page.close(); }
  });
}

for (const width of [700, 720, 768, 899, 900]) {
  test(`FAQ heading and answers fit the tablet reading rail at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await page.goto(`${origin}/studio`);
      const faq = page.getByRole("region", { name: "자주 묻는 질문" });
      const first = faq.locator("summary").first();
      await first.click();
      const heading = await faq.getByRole("heading").boundingBox();
      const question = await first.boundingBox();
      const answer = await faq.locator("details[open] p").boundingBox();
      if (width < 900) {
        assert.ok(question.y >= heading.y + heading.height + 16, "title sits above questions");
        assert.ok(Math.abs(question.x - heading.x) <= 1, "title and questions share a left edge");
      } else {
        assert.ok(question.x >= heading.x + heading.width + 24, "title sits beside questions");
      }
      assert.ok(answer.width <= 620, "answers stay within the reading measure");
    } finally { await page.close(); }
  });
}

for (const [width, height] of [[320, 568], [375, 667], [768, 1024], [1440, 900]]) {
  test(`ERP page fits without overflow and keeps readable copy and 44px targets at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(`${origin}/erp`);
      await page.locator("h1").waitFor();
      assert.equal(await page.locator("h1").count(), 1);
      const problems = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth) {
          issues.push(`horizontal scroll: ${document.documentElement.scrollWidth} > ${innerWidth}`);
        }
        for (const el of document.querySelectorAll("header a, nav a, main a, main button, summary, footer a")) {
          const { width: w, height: h } = el.getBoundingClientRect();
          if (w && h && (w < 44 || h < 44)) {
            issues.push(`small target (${Math.round(w)}x${Math.round(h)}): ${el.textContent.trim()}`);
          }
        }
        for (const el of document.querySelectorAll(".hero-lead, .body-copy, .detail-list li, .limits-box li, .faq-list details p, .cta-bottom p")) {
          if (parseFloat(getComputedStyle(el).fontSize) < 16) {
            issues.push(`small body copy: ${el.textContent.trim().slice(0, 30)}`);
          }
        }
        return issues;
      });
      assert.deepEqual(problems, []);
      const faq = page.locator("#faq summary").first();
      await faq.click();
      assert.ok(
        await page.locator("#faq details[open] p").first().evaluate(
          (el) => parseFloat(getComputedStyle(el).fontSize) >= 16 && el.getBoundingClientRect().width <= 620,
        ),
        "ERP FAQ answer stays readable and bounded",
      );
    } finally { await page.close(); }
  });
}
