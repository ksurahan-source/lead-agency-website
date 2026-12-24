import './helpers-route-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { adResults } from '../lib/adResults.js';
import { buildLeadStageEvent } from '../lib/metaLeadStages.js';

const act = (event, campaign, ad, n) => ({ event, campaign, ad, n });
test('one line per ad: loads, agreed visits, contacts, orders, signups and money', () => {
  const acts = [act('Load', 'c1', 'H01', 100), act('PageView', 'c1', 'H01', 60), act('Contact', 'c1', 'H01', 3), act('Load', '', '', 9), act('Lead', 'c1', 'H02', 1), act('CompleteRegistration', '', '', 2)];
  const payments = [{ ad_source: 'fbclid=F&utm_campaign=c1&utm_content=H01', amount: 50000 }, { ad_source: 'utm_campaign=c1&utm_content=H01', amount: 300000 }, { ad_source: '', amount: 1000 }, { ad_source: null, amount: 70000 }];
  const row = (campaign, ad, more) => ({ campaign, ad, loads: 0, visits: 0, contacts: 0, leads: 0, signups: 0, paid: 0, money: 0, ...more });
  assert.deepEqual(adResults(acts, payments), [
    row('c1', 'H01', { loads: 100, visits: 60, contacts: 3, paid: 2, money: 350000 }),
    row('', '', { loads: 9, signups: 2, paid: 1, money: 1000 }),
    row('c1', 'H02', { leads: 1 }),
    row(null, '', { paid: 1, money: 70000 }),
  ]);
});
const lead = { id: 'o-1', source: 'first-video', email: 'a@b.kr', phone: '01012345678', created_at: '2026-12-24 05:00:00', ad_source: 'fbclid=CLICK&utm_campaign=c1' };
test('money is told only when it came in, only for those who agreed, and with the click that brought them', async () => {
  const pay = { id: 'p-1', amount: 50000 }, { data: [paid] } = await buildLeadStageEvent(lead, 'paid', { payment: pay });
  assert.equal(paid.event_name, 'Purchase'); assert.equal(paid.event_id, 'pay_p-1'); assert.deepEqual(paid.custom_data, { value: 50000, currency: 'KRW' }); assert.equal(paid.user_data.fbc, `fb.1.${Date.parse('2026-12-24T05:00:00Z')}.CLICK`);
  assert.equal(await buildLeadStageEvent(lead, 'paid'), null, '금액 없이 결제를 알렸다');
  for (const said of [null, undefined]) assert.equal(await buildLeadStageEvent({ ...lead, ad_source: said }, 'paid', { payment: pay }), null, '동의하지 않은 손님을 알렸다');
  assert.ok(await buildLeadStageEvent({ ...lead, ad_source: '' }, 'paid', { payment: pay }), '광고 없이 온 동의한 손님');
});
test('every payment is kept and told once, and one that Meta missed can be told again', async (t) => {
  const { DatabaseSync } = await import('node:sqlite'), { readFile } = await import('node:fs/promises'); const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE leads (id TEXT PRIMARY KEY, status TEXT, source TEXT, source_id TEXT, email TEXT, phone TEXT, created_at TEXT, updated_at TEXT)");
  db.exec(await readFile(new URL('../db/migrations/0003_ad_numbers.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO leads (id,status,source,email,phone,ad_source,created_at) VALUES ('o-1','new','first-video','a@b.kr','010','utm_campaign=c1','2026-01-01 05:00:00')");
  const run = (sql, a = []) => ({ bind: (...b) => run(sql, b), run: async () => ({ meta: { changes: db.prepare(sql).run(...a).changes } }), first: async () => db.prepare(sql).get(...a) ?? null, all: async () => ({ results: db.prepare(sql).all(...a) }) });
  globalThis.__testEnv = { ADMIN_PASSWORD: 'test-only-password', META_ACCESS_TOKEN: 't', RETRY_REST_MS: 1, DB: { prepare: (sql) => run(sql) } };
  let isDown = false; const sent = []; t.mock.method(globalThis, 'fetch', async (url, init) => { if (isDown) return new Response('{}', { status: 503 }); sent.push(JSON.parse(init.body).data[0]); return new Response('{}'); });
  const { GET, PATCH } = await import('../app/api/leads/route.js'), headers = { 'x-admin-password': 'test-only-password' };
  const mark = async (body) => { const r = await PATCH(new Request('https://hi-ob.com/api/leads', { method: 'PATCH', headers, body: JSON.stringify({ id: 'o-1', status: 'paid', paymentId: 'pay-00000001', ...body }) })); return [r.status, await r.json()]; };
  for (const amount of [undefined, 0, -1, 1.5, '5만원', 1e12]) assert.equal((await mark({ amount }))[0], 400, String(amount));
  assert.equal((await mark({ amount: 1000, paymentId: undefined }))[0], 400); assert.equal((await mark({ id: 'none', amount: 1000 }))[0], 404); assert.equal(sent.length, 0);
  isDown = true; let [status, answer] = await mark({ amount: 50000 }); assert.deepEqual([status, answer.told], [200, false]);
  isDown = false; [status, answer] = await mark({ amount: 50000 }); assert.deepEqual([status, answer.told], [200, true]);
  await mark({ amount: 50000 }); assert.equal(sent.length, 1, '같은 입금을 두 번 알렸다');
  await mark({ amount: 300000, paymentId: 'pay-00000002' }); assert.deepEqual(sent.map((e) => e.custom_data.value), [50000, 300000]); assert.equal(new Set(sent.map((e) => e.event_id)).size, 2);
  const list = await (await GET(new Request('https://hi-ob.com/api/leads', { headers }))).json();
  assert.equal(list.leads[0].paid_amount, 350000); assert.deepEqual([list.ads[0].campaign, list.ads[0].paid, list.ads[0].money], ['c1', 2, 350000], '오래된 접수의 오늘 입금이 빠졌다');
});
