import './helpers-route-loader.mjs';
import test, { beforeEach } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const sha = (text) => createHash('sha256').update(text).digest('hex');
const read = (f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8');
const YES = 'hiob-cookies=yes; _fbp=fb.1.1.2; _fbc=fb.1.1.CLICK; hiob_src=utm_campaign%3Dc1%26fbclid%3DF';
const SIGNUP = { eventName: 'CompleteRegistration', eventId: `signup-${'a1'.repeat(16)}`, contentName: 'erp', eventSourceUrl: 'https://erp.hi-ob.com/signup', email: 'A@b.kr', clientIp: '9.9.9.9', clientUserAgent: 'Phone', visitor: 'v-9', country: 'KR' };
const VIEW = { eventName: 'PageView', eventId: 'e1', contentName: 'ads', eventSourceUrl: 'https://hi-ob.com/lead?token=S&fbclid=F', visitor: 'v-1', campaign: 'c1' };
let db;
beforeEach(async () => {
  db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE leads (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,company TEXT,inquiry TEXT,status TEXT,source TEXT,source_id TEXT,metadata TEXT,created_at DATETIME DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME)");
  db.exec(await read('db/migrations/0003_ad_numbers.sql'));
  db.exec("INSERT INTO leads (id,name,email,phone) VALUES ('order-1','김사장','Boss@Shop.kr','010-1234-5678')");
  const D1 = { prepare: (sql) => { const bound = (args) => ({ first: async () => db.prepare(sql).get(...args) ?? null, run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; } }); return { bind: (...args) => bound(args), ...bound([]) }; } };
  globalThis.__testEnv = { META_ACCESS_TOKEN: 't', META_PIXEL_ID: '1', RETRY_REST_MS: 1, DB: D1 };
  globalThis.__later = [];
});
const settled = () => Promise.all(globalThis.__later);
function meta(t, reply = () => new Response('{"events_received":1}')) {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push({ url: String(url), body: JSON.parse(init.body) }); return reply(sent.length); });
  return sent;
}
const post = async (route, body, headers = {}) => { const answer = await route.POST(new Request('https://hi-ob.com/api/x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'user-agent': 'UA', 'cf-connecting-ip': '1.2.3.4', 'cf-ipcountry': 'KR', origin: 'https://hi-ob.com', cookie: YES, ...headers } })); await settled(); return answer; };
const track = () => import('../app/api/track-view/route.js');

test('only names the rules know are passed on, and only to Meta', async (t) => {
  const route = await track(), sent = meta(t);
  for (const eventName of ['Purchase', 'x', undefined, 5]) assert.equal((await post(route, { eventName, eventId: 'e1' })).status, 400);
  assert.equal(sent.length, 0);
  assert.equal((await post(route, VIEW)).status, 202);
  assert.match(sent[0].url, /^https:\/\/graph\.facebook\.com\//);
  const [event] = sent[0].body.data, who = event.user_data;
  assert.equal(event.event_source_url, 'https://hi-ob.com/lead?fbclid=F');
  assert.deepEqual(event.custom_data, { content_name: 'ads' });
  assert.deepEqual([who.client_ip_address, who.client_user_agent, who.external_id, who.country], ['1.2.3.4', 'UA', [sha('v-1')], [sha('kr')]]);
});
test('nothing leaves without a yes, with a browser that refuses, or from a stranger’s page', async (t) => {
  const route = await track(), sent = meta(t);
  for (const headers of [{ cookie: '' }, { cookie: 'hiob-cookies=no; _fbp=fb.1.1.2' }, { 'sec-gpc': '1' }, { origin: 'https://evil.kr' }, { origin: 'https://hi-ob.com.evil.kr' }, { origin: 'https://tags.hi-ob.com' }, { origin: '' }]) assert.equal((await post(route, VIEW, headers)).status, 403, JSON.stringify(headers));
  assert.equal(sent.length, 0); assert.equal(db.prepare('SELECT count(*) n FROM acts').get().n, 0);
  for (const origin of ['https://studio.hi-ob.com', 'https://erp.hi-ob.com']) assert.equal((await post(route, VIEW, { origin })).status, 202);
});
test('an order counts only when it is in our list, and its contact comes from there', async (t) => {
  const route = await track(), sent = meta(t), lead = { ...VIEW, eventName: 'Lead', email: 'fake@x.kr', phone: '1' };
  assert.equal((await post(route, { ...lead, eventId: 'made-up' })).status, 404); assert.equal(sent.length, 0);
  assert.equal((await post(route, { ...lead, eventId: 'order-1' })).status, 202);
  const who = sent[0].body.data[0].user_data; assert.deepEqual([who.em, who.ph], [[sha('boss@shop.kr')], [sha('821012345678')]]); assert.deepEqual([who.fn, who.ln], [[sha('사장')], [sha('김')]]);
  assert.equal(db.prepare("SELECT ad_source FROM leads WHERE id='order-1'").get().ad_source, 'utm_campaign=c1&fbclid=F');
  assert.doesNotMatch(JSON.stringify(sent), /김|사장|boss@shop\.kr|1234-5678|fake/i);
  db.exec("UPDATE leads SET created_at=datetime('now','-3 days')"); assert.equal((await post(route, { ...lead, eventId: 'order-1' })).status, 404);
});
test('a signup is taken only from a server, never from a page', async (t) => {
  const route = await track(), sent = meta(t);
  for (const origin of ['https://hi-ob.com', 'https://evil.kr', 'null']) assert.equal((await post(route, SIGNUP, { origin })).status, 403);
  assert.equal((await post(route, { ...SIGNUP, eventId: 'x' }, { origin: '' })).status, 403);
  assert.equal((await post(route, SIGNUP, { origin: '', cookie: '', 'cf-ipcountry': 'US' })).status, 202);
  const who = sent[0].body.data[0].user_data;
  assert.deepEqual([who.em, who.client_ip_address, who.client_user_agent, who.external_id, who.country], [[sha('a@b.kr')], '9.9.9.9', 'Phone', [sha('v-9')], [sha('kr')]]);
  await post(route, { ...VIEW, email: 'A@b.kr', clientIp: '9.9.9.9' }); const view = sent[1].body.data[0].user_data; assert.equal(view.em, undefined); assert.equal(view.client_ip_address, '1.2.3.4');
  assert.doesNotMatch(JSON.stringify(sent), /A@b\.kr/i);
});
test('nonsense is refused, a slow Meta is tried again and never holds the visitor', async (t) => {
  const route = await track(); let sent = meta(t, (n) => { if (n < 3) throw new Error('down'); return new Response('{}'); });
  assert.equal((await post(route, 'not json')).status, 400);
  assert.equal((await post(route, 'x'.repeat(9000))).status, 413);
  assert.equal((await post(route, VIEW)).status, 202); assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map((s) => JSON.stringify(s.body))).size, 1, '다시 보낼 때 번호와 시각이 달라졌다');
  t.mock.restoreAll(); sent = meta(t, () => new Response('{"error":{"code":100}}', { status: 400 })); await post(route, VIEW); assert.equal(sent.length, 1, '틀린 요청을 다시 보냈다');
});
test('our own count keeps numbers and no person', async (t) => {
  const route = await track(); meta(t); await post(route, VIEW); await post(route, { ...VIEW, eventId: 'e2' });
  t.mock.restoreAll(); meta(t, () => new Response('{}', { status: 400 })); await post(route, { ...VIEW, eventId: 'e3', campaign: 'boss@shop.kr <script>' });
  const rows = db.prepare('SELECT event,product,path,campaign,n,told FROM acts ORDER BY campaign').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ event: 'PageView', product: 'ads', path: '/lead', campaign: '', n: 1, told: 0 }, { event: 'PageView', product: 'ads', path: '/lead', campaign: 'c1', n: 2, told: 2 }]);
  db.exec("DROP TABLE acts"); t.mock.restoreAll(); const sent = meta(t); assert.equal((await post(route, VIEW)).status, 202); assert.equal(sent.length, 1, '우리 기록이 고장 나면 광고 측정도 멈췄다');
});
test('junk addresses cannot crowd out an order or bring a person into our count', async (t) => {
  const route = await track(); meta(t); const view = (path) => ({ ...VIEW, eventSourceUrl: `https://hi-ob.com${path}` });
  db.exec("WITH RECURSIVE r(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM r WHERE i<2000) INSERT INTO acts SELECT date('now','+9 hours'),'PageView','ads','/x'||i,'','',1,1 FROM r");
  await post(route, view('/new')); await post(route, { ...view('/lead'), eventName: 'Lead', eventId: 'order-1' });
  const got = (event) => db.prepare("SELECT path FROM acts WHERE event=? AND path NOT LIKE '/x%'").all(event).map((r) => r.path);
  assert.deepEqual(got('PageView'), []); assert.deepEqual(got('Lead'), ['/lead']);
  db.exec('DELETE FROM acts'); await post(route, view('/lead/boss@shop.kr')); assert.deepEqual(got('PageView'), ['(그 밖)']);
});
test('what an advertiser calls an ad is kept, what looks like a person is not', async (t) => {
  const route = await track(); meta(t);
  for (const [campaign, ad] of [['[12월] 리드_A', 'H01/후킹(신규)'], ['010-1234-5678', 'a@b.kr']]) await post(route, { ...VIEW, campaign, ad });
  assert.deepEqual(db.prepare('SELECT campaign, ad FROM acts ORDER BY ad').all().map((r) => [r.campaign, r.ad]), [['', ''], ['[12월] 리드_A', 'H01/후킹(신규)']]);
});
test('a server writes the cookies again so that Safari does not forget them in a week', async (t) => {
  const route = await track(); meta(t); const set = (await post(route, VIEW, { cookie: `${YES}; session=PRIVATE` })).headers.getSetCookie();
  assert.deepEqual(set.map((c) => c.split('=')[0]), ['hiob-cookies', 'hiob_src', '_fbp', '_fbc']); assert.match(set[0], /^hiob-cookies=yes; Domain=\.hi-ob\.com; Path=\/; Max-Age=15552000; SameSite=Lax; Secure$/); assert.doesNotMatch(set.join(), /PRIVATE/);
  assert.equal((await post(route, VIEW, { cookie: 'hiob-cookies=no' })).headers.getSetCookie().length, 0);
});
test('a withdrawal frees the orders of that browser and needs no yes', async (t) => {
  const route = await track(), sent = meta(t), id = '0b9e7c1a-aaaa-4bbb-8ccc-0123456789ab';
  db.exec(`INSERT INTO leads (id,name,email,phone,ad_source) VALUES ('${id}','','a@b.kr','010','fbclid=F'),('other','','a@b.kr','010','fbclid=F')`);
  assert.equal((await post(route, { eventName: 'Withdraw', orders: [id, 'other', 5] }, { cookie: 'hiob-cookies=no' })).status, 202);
  assert.deepEqual(db.prepare('SELECT id, ad_source FROM leads WHERE ad_source IS NOT NULL').all().map((r) => r.id), ['other']); assert.equal(sent.length, 0);
  assert.equal((await post(route, { eventName: 'Withdraw', orders: [id] }, { origin: 'https://evil.kr' })).status, 403);
  assert.equal((await post(route, VIEW, { cookie: `${YES}; hiob-no=1` })).status, 403);
});
test('the old form only keeps the order; telling Meta is the one recorder’s work', async (t) => {
  const route = await import('../app/api/submit-lead/route.js'), sent = meta(t);
  const answer = await (await post(route, { name: '김손님', email: 'k@b.kr', phone: '010-1111-2222', company: '가게', inquiry: '비밀 고민' })).json();
  assert.equal(sent.length, 0); assert.equal(db.prepare('SELECT phone FROM leads WHERE id=?').get(answer.eventId).phone, '010-1111-2222');
  assert.equal((await post(await track(), { ...VIEW, eventName: 'Lead', eventId: answer.eventId })).status, 202);
  assert.doesNotMatch(JSON.stringify(sent), /비밀 고민|k@b\.kr|김손님|가게/);
});
test('old pages share the one tracker and hand no contact to outside tags', async () => {
  const layout = await read('app/layout.js');
  assert.match(layout, /<script defer src="\/site\/hiob-track\.js" \/>/);
  assert.doesNotMatch(layout, /DeferredAnalytics|TrackingBridge|GTM-|1715625702927911/);
  for (const f of ['components/LeadForm.js', 'components/CreativeVelocityForm.js']) { const code = await read(f); assert.match(code, /hiobTrack\?\.lead\(\{ id: data\.eventId \}\)/, f); assert.doesNotMatch(code, /dataLayer|fbq|captureMetaAttribution|300000/, f); }
  assert.match(await read('components/Footer.js'), /data-cookie-settings/);
});
