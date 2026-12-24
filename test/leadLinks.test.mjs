import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('/lead sends its e-commerce links to the e-commerce page, not the home page', async () => {
  const page = await readFile(new URL('../app/lead/page.js', import.meta.url), 'utf8');
  const hrefs = [...page.matchAll(/<Link href="([^"]+)"[^>]*>이커머스 마케팅/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, ['/ecom-agency', '/ecom-agency']);
});
