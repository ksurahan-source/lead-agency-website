import { cp, mkdir, readFile, writeFile, rm, rename } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const destination = new URL("./dist/", import.meta.url);
await rm(destination, { recursive: true, force: true });
await mkdir(new URL("site/media/", destination), { recursive: true });
let html = await readFile(new URL("./src/index.html", import.meta.url), "utf8");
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
    "--outdir=landing/dist/site",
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
      throw new Error("index.html is missing the /site/landing.css link placeholder");
    }
    html = html.replace(
      landingCssLink,
      () => `<style>${content.toString("utf8")}</style>`,
    );
  } else {
    html = html.replace(`/site/landing.${extension}`, `/site/${name}`);
  }
}
await writeFile(new URL("index.html", destination), html);

const erpBuilt = spawnSync(
  "npx",
  [
    "--yes",
    "--package=esbuild@0.28.1",
    "esbuild",
    "landing/src/erp.css",
    "--bundle",
    "--minify",
    "--outfile=landing/dist/site/erp.css",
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
await writeFile(new URL("erp.html", destination), erpHtml);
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
