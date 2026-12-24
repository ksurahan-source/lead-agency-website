import { cp, mkdir, readFile, writeFile, rm, rename } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { lettersReady, openValues, sellerShown } from "./video/letters.mjs";
import { sourceMark } from "./video/mark.mjs";
const root = fileURLToPath(new URL("..", import.meta.url));
// 시안은 dist-draft에만 만든다. 배포는 dist만 올린다.
const draft = process.env.VIDEO_DRAFT === "1";
const out = draft ? "dist-draft" : "dist";
const destination = new URL(`./${out}/`, import.meta.url);
await rm(destination, { recursive: true, force: true });
await mkdir(new URL("site/media/", destination), { recursive: true });
let html = await readFile(new URL("./src/studio.html", import.meta.url), "utf8");
html = html.replace(
  "<!-- CINEMA -->",
  await readFile(new URL("./src/cinema.html", import.meta.url), "utf8"),
);
let erpHtml = await readFile(new URL("./src/erp.html", import.meta.url), "utf8");
const logo = (await readFile(new URL("./src/logo.html", import.meta.url), "utf8")).trim();
html = html.replaceAll("<!-- LOGO -->", logo);
erpHtml = erpHtml.replaceAll("<!-- LOGO -->", logo);
// Publish only assets referenced by published pages. Rejected or untracked old films
// must never hitch a ride from the public directory into a production build.
const references = [
  ...new Set([
    ...(html.match(/\/site\/media\/[a-zA-Z0-9.-]+/g) || []),
    ...(erpHtml.match(/\/site\/media\/[a-zA-Z0-9.-]+/g) || []),
  ]),
];
const media = [];
for (const ref of references) {
  const content = await readFile(new URL(`./public${ref}`, import.meta.url));
  const dot = ref.lastIndexOf(".");
  const name = `${ref.slice(0, dot)}-${createHash("sha256").update(content).digest("hex").slice(0, 12)}${ref.slice(dot)}`;
  await writeFile(new URL(`.${name}`, destination), content);
  html = html.replaceAll(ref, name);
  erpHtml = erpHtml.replaceAll(ref, name);
  media.push({ file: name, bytes: content.length });
}
await cp(
  new URL("./public/favicon.ico", import.meta.url),
  new URL("favicon.ico", destination),
);
await cp(
  new URL("./public/site/favicon.svg", import.meta.url),
  new URL("site/favicon.svg", destination),
);
await cp(
  new URL("../public/favicon-32.png", import.meta.url),
  new URL("site/favicon-32.png", destination),
);
await cp(
  new URL("../public/apple-icon.png", import.meta.url),
  new URL("site/apple-icon.png", destination),
);
const built = spawnSync(
  "npx",
  [
    "--yes",
    "--package=esbuild@0.28.1",
    "esbuild",
    "landing/src/landing.js",
    "--bundle",
    "--splitting",
    "--minify",
    "--format=esm",
    "--entry-names=[name]",
    "--chunk-names=chunks/[name]-[hash]",
    `--outdir=landing/${out}/site`,
  ],
  { cwd: root, stdio: "inherit" },
);
if (built.status !== 0) throw new Error("Landing build failed");
const assets = {};
for (const extension of ["js", "css"]) {
  const from = new URL(`site/landing.${extension}`, destination),
    content = await readFile(from);
  const name = `landing-${createHash("sha256").update(content).digest("hex").slice(0, 12)}.${extension}`;
  await rename(from, new URL(`site/${name}`, destination));
  assets[extension] = { file: name, bytes: content.length };
  // Inline the minified landing stylesheet in HTML to remove a render-blocking
  // round trip for the first visit.
  if (extension === "css") {
    const landingCssLink = '<link rel="stylesheet" href="/site/landing.css" />';
    if (!html.includes(landingCssLink)) {
      throw new Error("studio.html is missing the /site/landing.css link placeholder");
    }
    html = html.replace(
      landingCssLink,
      () => `<style>${content.toString("utf8")}</style>`,
    );
  } else {
    html = html.replace(`/site/landing.${extension}`, `/site/${name}`);
  }
}
await writeFile(new URL("studio.html", destination), html);

const erpBuilt = spawnSync(
  "npx",
  [
    "--yes",
    "--package=esbuild@0.28.1",
    "esbuild",
    "landing/src/erp.css",
    "--bundle",
    "--minify",
    `--outfile=landing/${out}/site/erp.css`,
  ],
  { cwd: root, stdio: "inherit" },
);
if (erpBuilt.status !== 0) throw new Error("ERP stylesheet build failed");
const erpCssFrom = new URL("site/erp.css", destination);
const erpCssContent = await readFile(erpCssFrom);
const erpCssName = `erp-${createHash("sha256").update(erpCssContent).digest("hex").slice(0, 12)}.css`;
await rename(erpCssFrom, new URL(`site/${erpCssName}`, destination));
assets.erpCss = { file: erpCssName, bytes: erpCssContent.length };
const erpLink = '<link rel="stylesheet" href="/site/erp.css" />';
if (!erpHtml.includes(erpLink)) {
  throw new Error("erp.html is missing the /site/erp.css link placeholder");
}
erpHtml = erpHtml.replace(
  erpLink,
  () => `<style>${erpCssContent.toString("utf8")}</style>`,
);
// 모든 공개 페이지가 같이 쓰는 측정 파일. Studio와 ERP도 이 주소에서 가져가므로 이름을 바꾸지 않는다.
const tracked = spawnSync("npx", ["--yes", "--package=esbuild@0.28.1", "esbuild", "landing/src/track.mjs", "--bundle", "--minify", "--format=iife", "--target=es2020", `--outfile=landing/${out}/site/hiob-track.js`], { cwd: root, stdio: "inherit" });
if (tracked.status !== 0) throw new Error("Tracker build failed");
const framed = spawnSync("npx", ["--yes", "--package=esbuild@0.28.1", "esbuild", "landing/src/track-frame.mjs", "--bundle", "--minify", "--format=iife", "--target=es2020", `--outfile=landing/${out}/site/tags.js`], { cwd: root, stdio: "inherit" });
if (framed.status !== 0) throw new Error("Tag frame build failed");
await cp(new URL("./src/tags.html", import.meta.url), new URL("site/tags.html", destination));
assets.track = { file: "hiob-track.js", bytes: (await readFile(new URL("site/hiob-track.js", destination))).length };
await writeFile(new URL("erp.html", destination), erpHtml);
// 홈: 가격과 예시는 Rust가 틀에 채운다. 스타일은 문서 안에 넣어 첫 그림이 기다리지 않게 한다.
{
  const page = spawnSync("cargo", ["run", "--release", "--quiet", "--bin", "page", "--manifest-path", "landing/video/Cargo.toml", "--", "landing/home/page.html", "landing/video/offer.json", draft ? "draft" : "publish"], { cwd: root, encoding: "utf8" });
  if (page.status !== 0) throw new Error(`홈을 만들지 못했습니다. ${page.stderr || page.error}`);
  const bundled = spawnSync("npx", ["--yes", "--package=esbuild@0.28.1", "esbuild", "landing/src/home.js", "landing/src/home.css", "--bundle", "--minify", "--format=esm", "--target=es2020", `--outdir=landing/${out}/site`], { cwd: root, stdio: "inherit" });
  if (bundled.status !== 0) throw new Error("Home page build failed");
  const css = await readFile(new URL("site/home.css", destination), "utf8"), js = await readFile(new URL("site/home.js", destination));
  const jsName = `home-${createHash("sha256").update(js).digest("hex").slice(0, 12)}.js`;
  await rename(new URL("site/home.js", destination), new URL(`site/${jsName}`, destination));
  await rm(new URL("site/home.css", destination));
  let home = page.stdout.replace("<!-- LOGO -->", () => logo).replace("/site/home.js", `/site/${jsName}`).replace('<link rel="stylesheet" href="/site/home.css">', () => `<style>${css}</style>`);
  for (const ref of new Set(home.match(/\/site\/media\/(?:first|home)-[a-z0-9-]+\.[a-z0-9]+/g))) {
    const content = await readFile(new URL(`./public${ref}`, import.meta.url)), dot = ref.lastIndexOf(".");
    const name = `${ref.slice(0, dot)}-${createHash("sha256").update(content).digest("hex").slice(0, 12)}${ref.slice(dot)}`;
    await writeFile(new URL(`.${name}`, destination), content);
    home = home.replaceAll(ref, name);
    if (!media.some((m) => m.file === name)) media.push({ file: name, bytes: content.length });
  }
  await writeFile(new URL("index.html", destination), home);
  assets.home = { file: jsName, bytes: js.length, css: css.length };
}
// 첫 편 페이지: 값이 모두 정해졌을 때만 공개용으로 만든다. VIDEO_DRAFT=1이면 시안을 만든다.
const offer = await readFile(new URL("./video/offer.json", import.meta.url), "utf8");
const UNDECIDED = 3;
// 공개하지 않을 때는 Rust가 없는 컴퓨터에서도 홈페이지를 만들 수 있어야 한다.
const made = !draft && openValues(offer).length ? { status: UNDECIDED, stderr: `대표가 정하지 않은 값: ${openValues(offer).join(", ")}` } : spawnSync("cargo", ["run", "--release", "--quiet", "--bin", "page", "--manifest-path", "landing/video/Cargo.toml", "--", "landing/video/page.html", "landing/video/offer.json", draft ? "draft" : "publish"], { cwd: root, encoding: "utf8" });
if (made.status === UNDECIDED) {
  console.log(`/first는 아직 만들지 않습니다. ${made.stderr.trim()}`);
} else if (made.status !== 0) {
  throw new Error(`/first를 만들지 못했습니다. ${made.stderr || made.error}`);
} else {
  if (!draft && !lettersReady(await readFile(new URL("./wrangler.toml", import.meta.url), "utf8"))) throw new Error("접수 편지를 보낼 수 없습니다. landing/wrangler.toml에 [[send_email]] name=\"MAIL\"과 [vars] OWNER_MAIL, ORDER_FROM을 적어 주세요.");
  if ((await readFile(new URL("./video/order.wasm.mark", import.meta.url), "utf8")).trim() !== (await sourceMark())) throw new Error("order.wasm이 지금 소스와 다릅니다. landing/video/wasm.sh를 돌려 주세요.");
  const bundled = spawnSync("npx", ["--yes", "--package=esbuild@0.28.1", "esbuild", "landing/src/video.js", "landing/src/video.css", "--bundle", "--external:/site/*", "--minify", "--format=esm", "--target=es2019", `--outdir=landing/${out}/site`], { cwd: root, stdio: "inherit" });
  if (bundled.status !== 0) throw new Error("Video page build failed");
  const css = await readFile(new URL("site/video.css", destination), "utf8");
  const js = await readFile(new URL("site/video.js", destination));
  const jsName = `video-${createHash("sha256").update(js).digest("hex").slice(0, 12)}.js`;
  await rename(new URL("site/video.js", destination), new URL(`site/${jsName}`, destination));
  await rm(new URL("site/video.css", destination));
  const biz = made.stdout.match(/<div class="footer-biz"[\s\S]*?<\/div>/)?.[0];
  if (!biz) throw new Error("video/page.html has no business information");
  if (!draft && !sellerShown(biz, JSON.parse(offer).seller)) throw new Error("하단 사업자 정보가 확정한 판매 주체와 다릅니다. landing/video/page.html과 offer.json의 seller를 맞춰 주세요.");
  let videoHtml = made.stdout.replace("<!-- LOGO -->", () => logo).replace("/site/video.js", `/site/${jsName}`).replace('<link rel="stylesheet" href="/site/video.css">', () => `<style>${css}</style>`);
  for (const ref of new Set(videoHtml.match(/\/site\/media\/first-[a-z0-9-]+\.[a-z0-9]+/g))) {
    const content = await readFile(new URL(`./public${ref}`, import.meta.url)), dot = ref.lastIndexOf(".");
    const name = `${ref.slice(0, dot)}-${createHash("sha256").update(content).digest("hex").slice(0, 12)}${ref.slice(dot)}`;
    await writeFile(new URL(`.${name}`, destination), content);
    videoHtml = videoHtml.replaceAll(ref, name);
    if (!media.some((m) => m.file === name)) media.push({ file: name, bytes: content.length });
  }
  await writeFile(new URL("first.html", destination), videoHtml);
  assets.video = { file: jsName, bytes: js.length, css: css.length };
}
const source = spawnSync("git", ["rev-parse", "HEAD"], {
  cwd: root,
  encoding: "utf8",
}).stdout.trim();
await writeFile(
  new URL("site/version.json", destination),
  JSON.stringify({ source, builtAt: new Date().toISOString(), assets, media }),
);
console.log(
  JSON.stringify({
    source,
    assets,
    mediaBytes: media.reduce((n, m) => n + m.bytes, 0),
  }),
);
