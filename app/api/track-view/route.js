import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { countAct } from '@/lib/acts';
import { FBC_COOKIE_NAME, FBP_COOKIE_NAME, getCookieFromString } from '@/lib/metaAttribution';
import { hashedContact, sha256 } from '@/lib/metaContact';
import { sendToMeta } from '@/lib/metaSend';
import { agreed, cleanAddress, fromOurPage } from '@/lib/measure';
import { COOKIE, EVENTS, OURS_ONLY, PRODUCTS, SOURCE, VISITOR, WITH_CONTACT } from '@/lib/measureRules';

export const runtime = 'edge';

const BODY_MOST = 8000;
const text = (value, most = 300) => (typeof value === 'string' && value ? value.slice(0, most) : undefined);
const reply = (status) => NextResponse.json({ success: status < 300 }, { status });
const hashed = async (value) => (value ? [await sha256(value)] : undefined);
const filled = (row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));

// Only an order kept in our own list within a day counts. Its contact is read from there, never from the browser.
const orderOf = (DB, id) => DB.prepare("SELECT name, email, phone FROM leads WHERE id = ? AND created_at > datetime('now', '-1 day')").bind(id).first();
// Kept even when empty: it also says that this person agreed to cookies.
async function keepSource(DB, id, source) {
  try { await DB.prepare('UPDATE leads SET ad_source = ? WHERE id = ? AND ad_source IS NULL').bind(String(source ?? '').slice(0, 1200), id).run(); } catch (error) { console.error('[track-view] ad source not kept', String(error)); }
}

// Safari forgets cookies written by a page after a week. Written again by a server, they last as long as we promised.
const LASTING = [[COOKIE, 180], [VISITOR, 180], [SOURCE, 90], [FBP_COOKIE_NAME, 90], [FBC_COOKIE_NAME, 90]];
function renewed(answer, jar) {
  for (const [name, days] of LASTING) {
    const value = jar?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
    if (value && /^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]{1,1500}$/.test(value)) answer.headers.append('Set-Cookie', `${name}=${value}; Domain=.hi-ob.com; Path=/; Max-Age=${days * 86400}; SameSite=Lax; Secure`);
  }
  return answer;
}

// Someone took the yes back: the orders of that browser no longer count as agreed, so a later payment is not told.
// Knowing an order's long random number is the only right this needs, and all it can do is stop the telling.
async function withdraw(request, { orders }) {
  if (!fromOurPage(request.headers.get('origin')) || !Array.isArray(orders)) return reply(403);
  const { DB } = getRequestContext().env;
  for (const id of orders.slice(0, 10)) if (/^[0-9a-f-]{36}$/.test(id)) await DB.prepare('UPDATE leads SET ad_source = NULL WHERE id = ?').bind(id).run();
  return reply(202);
}

// The browser calls this after a yes to cookies; our signup servers call it for people who said yes.
export async function POST(request) {
  const raw = await request.text();
  if (raw.length > BODY_MOST) return reply(413);
  let body;
  try { body = JSON.parse(raw); } catch { return reply(400); }
  if (body?.eventName === 'Withdraw') return withdraw(request, body);
  const { eventName } = body ?? {}, eventId = text(body?.eventId, 80);
  if (!EVENTS.includes(eventName) || !eventId) return reply(400);

  const { env, ctx } = getRequestContext(), headers = request.headers, cookie = headers.get('cookie'), ours = OURS_ONLY.includes(eventName);
  // A browser always names its page in Origin, so a signup with one did not come from our servers. A stranger's script can still
  // lie here, as it can to Meta itself: a pixel number is public. What is real is counted in our own account list.
  if (ours ? headers.get('origin') || !/^signup-[0-9a-f]{32}$/.test(eventId) : !fromOurPage(headers.get('origin')) || !agreed(headers)) return reply(403);
  let contact = ours ? { email: body.email } : null;
  if (!ours && WITH_CONTACT.includes(eventName)) {
    contact = await orderOf(env.DB, eventId);
    if (!contact) return reply(404);
    await keepSource(env.DB, eventId, getCookieFromString(cookie, SOURCE));
  }
  // A signup is told by our own server, so the visitor's address, browser and country come in the body.
  const from = ours
    ? { ip: text(body.clientIp, 60), agent: text(body.clientUserAgent), country: text(body.country, 2) }
    : { ip: headers.get('cf-connecting-ip') ?? undefined, agent: headers.get('user-agent') ?? undefined, country: headers.get('cf-ipcountry') ?? undefined };
  const address = cleanAddress(body.eventSourceUrl), name = text(body.contentName, 100), product = name?.split(':')[0];
  const known = PRODUCTS.includes(product);
  const event = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    action_source: 'website',
    event_source_url: address,
    event_id: eventId,
    user_data: filled({
      fbc: getCookieFromString(cookie, FBC_COOKIE_NAME) || text(body.fbc, 400), fbp: getCookieFromString(cookie, FBP_COOKIE_NAME) || text(body.fbp, 100),
      client_ip_address: from.ip, client_user_agent: from.agent,
      external_id: await hashed(text(body.visitor, 80)), country: await hashed(/^[A-Z]{2}$/.test(from.country ?? '') && from.country !== 'XX' ? from.country.toLowerCase() : undefined),
      ...(contact && await hashedContact(contact)),
    }),
    custom_data: known ? { content_name: name } : {},
  };
  const tell = async () => {
    const told = env.META_ACCESS_TOKEN ? await sendToMeta(env, event) : false;
    await countAct(env.DB, { event: eventName, product: known ? product : '', address, campaign: text(body.campaign, 80), ad: text(body.ad, 80), goal: WITH_CONTACT.includes(eventName), told });
  };
  // The visitor does not wait for Meta.
  ctx.waitUntil(tell());
  return ours ? reply(202) : renewed(reply(202), cookie);
}
