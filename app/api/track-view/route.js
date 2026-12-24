import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { countAct } from '@/lib/acts';
import { FBC_COOKIE_NAME, FBP_COOKIE_NAME, getCookieFromString } from '@/lib/metaAttribution';
import { hashedContact, sha256 } from '@/lib/metaContact';
import { sendToMeta } from '@/lib/metaSend';
import { agreed, cleanAddress, fromOurPage } from '@/lib/measure';
import { EVENTS, OURS_ONLY, PRODUCTS, SOURCE, WITH_CONTACT } from '@/lib/measureRules';

export const runtime = 'edge';

const BODY_MOST = 8000;
const OUR_ZONE = 'hi-ob.com';
const text = (value, most = 300) => (typeof value === 'string' && value ? value.slice(0, most) : undefined);
const reply = (status) => NextResponse.json({ success: status < 300 }, { status });
const hashed = async (value) => (value ? [await sha256(value)] : undefined);
const filled = (row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));

// Only an order kept in our own list within a day counts. Its contact is read from there, never from the browser.
const orderOf = (DB, id) => DB.prepare("SELECT email, phone FROM leads WHERE id = ? AND created_at > datetime('now', '-1 day')").bind(id).first();
async function keepSource(DB, id, source) {
  if (!source) return;
  try { await DB.prepare('UPDATE leads SET ad_source = ? WHERE id = ? AND ad_source IS NULL').bind(source.slice(0, 600), id).run(); } catch (error) { console.error('[track-view] ad source not kept', String(error)); }
}

// The browser calls this after a yes to cookies; our signup servers call it for people who said yes.
export async function POST(request) {
  const raw = await request.text();
  if (raw.length > BODY_MOST) return reply(413);
  let body;
  try { body = JSON.parse(raw); } catch { return reply(400); }
  const { eventName } = body ?? {}, eventId = text(body?.eventId, 80);
  if (!EVENTS.includes(eventName) || !eventId) return reply(400);

  const { env, ctx } = getRequestContext(), headers = request.headers, cookie = headers.get('cookie'), ours = OURS_ONLY.includes(eventName);
  // Cloudflare itself writes cf-worker on what a worker sends, naming the zone that owns the worker.
  if (ours ? headers.get('cf-worker') !== OUR_ZONE : !fromOurPage(headers.get('origin')) || !agreed(headers)) return reply(403);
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
    await countAct(env.DB, { event: eventName, product: known ? product : '', address, campaign: text(body.campaign, 80), told });
  };
  // The visitor does not wait for Meta.
  ctx.waitUntil(tell());
  return reply(202);
}
