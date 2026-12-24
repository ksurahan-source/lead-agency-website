import './helpers-route-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { adResults } from '../lib/adResults.js';
import { buildLeadStageEvent } from '../lib/metaLeadStages.js';

const act = (event, campaign, ad, n) => ({ event, campaign, ad, n });
test('one line per ad: loads, agreed visits, contacts, orders, signups and money', () => {
  const acts = [act('Load', 'c1', 'H01', 100), act('PageView', 'c1', 'H01', 60), act('Contact', 'c1', 'H01', 3), act('Load', '', '', 9), act('Lead', 'c1', 'H02', 1), act('CompleteRegistration', '', '', 2)];
  const leads = [{ ad_source: 'fbclid=F&utm_campaign=c1&utm_content=H01', status: 'paid', paid_amount: 50000 }, { ad_source: 'utm_campaign=c1&utm_content=H01', status: 'new' }, { ad_source: null, status: 'paid', paid_amount: 70000 }];
  assert.deepEqual(adResults(acts, leads), [
    { campaign: 'c1', ad: 'H01', loads: 100, visits: 60, contacts: 3, leads: 0, signups: 0, paid: 1, money: 50000 },
    { campaign: '', ad: '', loads: 9, visits: 0, contacts: 0, leads: 0, signups: 2, paid: 1, money: 70000 },
    { campaign: 'c1', ad: 'H02', loads: 0, visits: 0, contacts: 0, leads: 1, signups: 0, paid: 0, money: 0 },
  ]);
});
const lead = { id: 'o-1', source: 'first-video', email: 'a@b.kr', phone: '01012345678', created_at: '2026-12-24 05:00:00', ad_source: 'fbclid=CLICK&utm_campaign=c1' };
test('money is told only when it came in, only for those who agreed, and with the click that brought them', async () => {
  const { data: [paid] } = await buildLeadStageEvent({ ...lead, paid_amount: 50000 }, 'paid');
  assert.equal(paid.event_name, 'Purchase'); assert.deepEqual(paid.custom_data, { value: 50000, currency: 'KRW' }); assert.equal(paid.user_data.fbc, `fb.1.${Date.parse('2026-12-24T05:00:00Z')}.CLICK`);
  assert.equal(await buildLeadStageEvent(lead, 'paid'), null, '금액 없이 결제를 알렸다');
  for (const said of [null, undefined]) assert.equal(await buildLeadStageEvent({ ...lead, ad_source: said, paid_amount: 50000 }, 'paid'), null, '동의하지 않은 손님을 알렸다');
  assert.ok(await buildLeadStageEvent({ ...lead, ad_source: '', paid_amount: 1000 }, 'paid'), '광고 없이 온 동의한 손님');
});
test('the admin marks money once, with a real amount', async (t) => {
  const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE leads (id TEXT PRIMARY KEY, status TEXT, source TEXT, source_id TEXT, email TEXT, phone TEXT, ad_source TEXT, paid_amount INTEGER, created_at TEXT, updated_at TEXT); INSERT INTO leads VALUES ('o-1','new','first-video',NULL,'a@b.kr','010','',NULL,'2026-12-24 05:00:00',NULL)");
  const run = (sql, a = []) => ({ bind: (...b) => run(sql, b), run: async () => ({ meta: { changes: db.prepare(sql).run(...a).changes } }), first: async () => db.prepare(sql).get(...a), all: async () => ({ results: db.prepare(sql).all(...a) }) });
  globalThis.__testEnv = { ADMIN_PASSWORD: 'test-only-password', META_ACCESS_TOKEN: 't', DB: { prepare: (sql) => run(sql) } };
  const sent = []; t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{}'); });
  const { PATCH } = await import('../app/api/leads/route.js');
  const mark = (body) => PATCH(new Request('https://hi-ob.com/api/leads', { method: 'PATCH', headers: { 'x-admin-password': 'test-only-password' }, body: JSON.stringify({ id: 'o-1', status: 'paid', ...body }) }));
  for (const amount of [undefined, 0, -1, 1.5, '5만원', 1e12]) assert.equal((await mark({ amount })).status, 400, String(amount));
  assert.equal((await mark({ id: 'none', amount: 1000 })).status, 404); assert.equal(sent.length, 0);
  assert.equal((await mark({ amount: 50000 })).status, 200); assert.equal(sent[0].data[0].custom_data.value, 50000);
  assert.equal((await mark({ amount: 50000 })).status, 200); assert.equal(new Set(sent.map((s) => s.data[0].event_id)).size, 1);
});
