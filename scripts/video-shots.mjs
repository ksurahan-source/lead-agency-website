// 덱의 카드가 화면에 들어왔을 때 모습을 찍는다. 쓰기: node scripts/video-shots.mjs <폴더> [폭] [높이]
import { chromium } from "playwright-core";
import { start } from "../landing/video-server.mjs";
const [out, w = 1440, h = 900] = process.argv.slice(2); const site = await start(); const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); await p.goto(`${site.origin}/first`); await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/s0.png` });
for (const [i, c] of "abcde".split("").entries()) { await p.evaluate((c) => { const e = document.querySelector(`.card.${c}`); const y = [...e.parentElement.children].slice(0, [...e.parentElement.children].indexOf(e)).reduce((n, x) => n + x.offsetHeight + parseFloat(getComputedStyle(e.parentElement).rowGap), 0); scrollTo(0, document.querySelector(".cards").getBoundingClientRect().top + scrollY + y - 60); }, c); await p.waitForTimeout(4200); await p.screenshot({ path: `${out}/s${i + 1}.png` }); }
await b.close(); site.close();
