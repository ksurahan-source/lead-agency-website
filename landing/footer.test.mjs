// 홈페이지와 ERP 소개 페이지의 하단은 판매 주체인 히옵의 등록 정보를 보여 준다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
for (const name of ["home/page", "src/studio", "src/erp"]) test(`${name}.html shows HIOB as the business at the foot`, async () => {
  const html = await readFile(new URL(`./${name}.html`, import.meta.url), "utf8");
  const foot = html.match(/<div class="footer-biz"[\s\S]*?<\/div>/)?.[0] ?? "";
  for (const own of ["상호: 히옵(HIOB)", "대표자: 최수라한", "862-32-01771", "부림로 28-13, 202호(부림동)", "070-8983-8465", "support@hi-ob.com"]) assert.ok(foot.includes(own), own);
  assert.doesNotMatch(html, /부림트레이딩|481-54-00634|박청운|부림3길/);
});
