// 브라우저 파일이 Rust 표와 같은 답을 내는지, 파일 크기와 붙인 자리를 본다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
const read = (f) => readFile(new URL(f, import.meta.url), "utf8");
test("the browser reads the Rust table the same way", async () => {
  const { place, clean } = await import("./src/track-rules.mjs");
  const cases = JSON.parse(await read("./track/cases.json"));
  assert.ok(cases.places.length > 100);
  for (const [host, path, product] of cases.places) assert.equal(place(host, path), product, host + path);
  for (const [from, to] of cases.addresses) assert.equal(clean(from), to);
});
test("the file is small and is the only place that loads outside tags", async () => {
  const code = await read("./dist/site/hiob-track.js");
  assert.ok(gzipSync(code).length <= 6144, `${gzipSync(code).length}`);
  assert.doesNotMatch(code, /facebook|googletagmanager|fbq|dataLayer/, "손님 페이지에 바깥 태그가 있다"); const frame = await read("./dist/site/tags.js"); for (const say of ["G-ZSRNLEWD1F", "1715625702927911"]) assert.ok(frame.includes(say), say); assert.doesNotMatch(frame, /GTM-/);
  for (const page of ["index", "studio", "erp", "first"]) { const html = await read(`./dist/${page}.html`); assert.match(html, /<script defer src="\/site\/hiob-track\.js"><\/script>/, page); assert.doesNotMatch(html, /googletagmanager|fbevents/); }
  for (const js of (await (await import("node:fs/promises")).readdir(new URL("./dist/site/", import.meta.url))).filter((f) => f.endsWith(".js") && f !== "tags.js")) assert.doesNotMatch(await read(`./dist/site/${js}`), /googletagmanager|fbevents|fbq\(/, js);
});
test("every kind of public page we serve carries the tracker and a way to change the answer", async () => {
  const [layout, help, home, studio, erp, first, worker, helpWorker] = await Promise.all(["../app/layout.js", "../help-center/dist/help/index.html", "./dist/index.html", "./dist/studio.html", "./dist/erp.html", "./dist/first.html", "./worker.mjs", "../help-center/worker.mjs"].map(read));
  for (const page of [layout, help, home, studio, erp, first]) assert.match(page, /\/site\/hiob-track\.js/);
  for (const page of [help, home, studio, erp, first]) assert.match(page, /data-cookie-settings/);
  const policy = (code) => code.match(/CONTENT_SECURITY_POLICY =\s*"([^"]+)"/)[1]; assert.equal(policy(helpWorker), policy(worker));
});
