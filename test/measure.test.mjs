import './helpers-route-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const sha = (text) => createHash('sha256').update(text).digest('hex');
const read = (f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8');
const YES = 'hiob-cookies=yes; _fbp=fb.1.1.2; _fbc=fb.1.1.CLICK';
function meta(t, reply = () => new Response('{"events_received":1}')) {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push({ url: String(url), body: JSON.parse(init.body) }); return reply(); });
  return sent;
}
const post = (route, body, headers = {}) => route.POST(new Request('https://hi-ob.com/api/x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'user-agent': 'UA', 'cf-connecting-ip': '1.2.3.4', ...headers } }));
globalThis.__testEnv = { META_ACCESS_TOKEN: 't', META_PIXEL_ID: '1', DB: { prepare: () => ({ bind: () => ({ run: async () => ({}) }) }) } };

test('only names the rules know are passed on, and only to Meta', async (t) => {
  const route = await import('../app/api/track-view/route.js'), sent = meta(t);
  for (const eventName of ['Purchase', 'x', undefined, 5]) assert.equal((await post(route, { eventName, eventId: 'e1' })).status, 400);
  assert.equal(sent.length, 0);
  assert.equal((await post(route, { eventName: 'PageView', eventId: 'e1', contentName: 'ads', eventSourceUrl: 'https://hi-ob.com/lead?token=S&fbclid=F' })).status, 200);
  assert.match(sent[0].url, /^https:\/\/graph\.facebook\.com\//);
  const [event] = sent[0].body.data;
  assert.equal(event.event_source_url, 'https://hi-ob.com/lead?fbclid=F');
  assert.deepEqual(event.custom_data, { content_name: 'ads' });
  assert.deepEqual([event.user_data.client_ip_address, event.user_data.client_user_agent], ['1.2.3.4', 'UA']);
});
test('a contact is hashed, and taken only with an order or a signup', async (t) => {
  const route = await import('../app/api/track-view/route.js'), sent = meta(t);
  await post(route, { eventName: 'Lead', eventId: 'a', email: 'A@b.kr', phone: '010-1-2' });
  await post(route, { eventName: 'CompleteRegistration', eventId: 'b', email: 'A@b.kr', clientIp: '9.9.9.9', clientUserAgent: 'Phone' });
  await post(route, { eventName: 'PageView', eventId: 'c', email: 'A@b.kr', clientIp: '9.9.9.9' });
  const [lead, signup, view] = sent.map((s) => s.body.data[0].user_data);
  assert.deepEqual(lead.em, [sha('a@b.kr')]); assert.deepEqual(signup.em, [sha('a@b.kr')]); assert.equal(view.em, undefined);
  assert.deepEqual([signup.client_ip_address, signup.client_user_agent, view.client_ip_address], ['9.9.9.9', 'Phone', '1.2.3.4']);
  assert.doesNotMatch(JSON.stringify(sent), /A@b\.kr/i);
});
test('nonsense is refused and a silent Meta does not hang us', async (t) => {
  const route = await import('../app/api/track-view/route.js');
  meta(t, () => { throw new Error('down'); });
  assert.equal((await post(route, 'not json')).status, 400);
  assert.equal((await post(route, 'x'.repeat(9000))).status, 413);
  assert.equal((await post(route, { eventName: 'PageView', eventId: 'e' })).status, 502);
});
test('an old form tells Meta only of those who agreed, without made-up money', async (t) => {
  const route = await import('../app/api/submit-lead/route.js'), sent = meta(t);
  const lead = { name: '김손님', email: 'k@b.kr', phone: '010-1111-2222', company: '가게', inquiry: '비밀 고민' };
  for (const cookie of ['', 'hiob-cookies=no', '_fbp=fb.1.1.2']) assert.equal((await post(route, lead, { cookie })).status, 200);
  assert.equal(sent.length, 0);
  const answer = await (await post(route, lead, { cookie: YES })).json();
  assert.equal(sent.length, 1); const [event] = sent[0].body.data;
  assert.equal(event.event_id, answer.eventId); assert.equal(event.user_data.fbc, 'fb.1.1.CLICK'); assert.equal(event.custom_data.value, undefined);
  assert.doesNotMatch(JSON.stringify(sent), /비밀 고민|k@b\.kr|김손님|가게/);
});
test('old pages share the one tracker and hand no contact to outside tags', async () => {
  const layout = await read('app/layout.js');
  assert.match(layout, /<script defer src="\/site\/hiob-track\.js" \/>/);
  assert.doesNotMatch(layout, /DeferredAnalytics|TrackingBridge|GTM-|1715625702927911/);
  for (const f of ['components/LeadForm.js', 'components/CreativeVelocityForm.js']) { const code = await read(f); assert.match(code, /hiobTrack\?\.lead\(\{ id: data\.eventId, server: false \}\)/, f); assert.doesNotMatch(code, /dataLayer|fbq|captureMetaAttribution|300000/, f); }
  assert.match(await read('components/Footer.js'), /data-cookie-settings/);
});
