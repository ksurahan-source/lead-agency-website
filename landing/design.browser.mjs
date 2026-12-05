import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const origin = process.env.LANDING_ORIGIN || "http://127.0.0.1:8798";
const orange = "rgb(240, 106, 67)";
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function checkFilmPlacement(page, header) {
  const frame = await page.locator(".film-viewport").boundingBox();
  const heading = await page.locator(header).boundingBox();
  const controls = await page.locator(".cinema-bottom").boundingBox();
  assert.ok(frame.y >= heading.y + heading.height + 4, "film clears the heading");
  assert.ok(frame.y + frame.height <= controls.y - 4, "film clears playback controls");
}

for (const [width, height] of [[320, 568], [375, 667], [768, 1024], [1440, 900]]) {
  test(`home fits the film, reading copy and controls at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(origin);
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
        for (const el of document.querySelectorAll(".manifesto-bottom p,.refine-copy p:not(.eyebrow),.faq details p")) {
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
    await page.goto(origin);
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
