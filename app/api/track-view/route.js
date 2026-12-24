import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { FBP_COOKIE_NAME, getCookieFromString, resolveFbc } from '@/lib/metaAttribution';
import { hashedContact } from '@/lib/metaContact';
import { cleanAddress } from '@/lib/measure';
import { EVENTS, WITH_CONTACT } from '@/lib/measureRules';

export const runtime = 'edge';

const BODY_MOST = 8000;
const PATIENCE_MS = 4000;
const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env;
  }
};
const text = (value, most = 300) => (typeof value === 'string' && value ? value.slice(0, most) : undefined);
const refuse = (status) => NextResponse.json({ success: false }, { status });

// The browser calls this only after a yes to cookies; our signup servers call it for people who said yes.
export async function POST(request) {
  const raw = await request.text();
  if (raw.length > BODY_MOST) return refuse(413);
  let body;
  try { body = JSON.parse(raw); } catch { return refuse(400); }
  const { eventName } = body ?? {}, eventId = text(body?.eventId, 80);
  if (!EVENTS.includes(eventName) || !eventId) return refuse(400);

  const env = getEnv();
  if (!env.META_ACCESS_TOKEN) return NextResponse.json({ success: true, capiStatus: 'not_configured' });

  const headers = request.headers, cookie = headers.get('cookie'), withContact = WITH_CONTACT.includes(eventName), signup = eventName === 'CompleteRegistration';
  const fbp = getCookieFromString(cookie, FBP_COOKIE_NAME) || text(body.fbp, 100);
  const fbc = text(body.fbc, 400) || resolveFbc({ cookieHeader: cookie, pageUrl: body.eventSourceUrl, referer: headers.get('referer') });
  // A signup is told by our own server, so the visitor's address and browser come in the body.
  const ip = (signup && text(body.clientIp, 60)) || headers.get('cf-connecting-ip');
  const agent = (signup && text(body.clientUserAgent)) || headers.get('user-agent');
  const contentName = text(body.contentName, 100);
  const payload = {
    ...(env.META_TEST_EVENT_CODE && { test_event_code: env.META_TEST_EVENT_CODE }),
    data: [{
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      action_source: 'website',
      event_source_url: cleanAddress(body.eventSourceUrl),
      event_id: eventId,
      user_data: {
        ...(fbc && { fbc }), ...(fbp && { fbp }), ...(ip && { client_ip_address: ip }), ...(agent && { client_user_agent: agent }),
        ...(withContact && await hashedContact({ email: body.email, phone: body.phone })),
      },
      custom_data: contentName ? { content_name: contentName } : {},
    }],
  };
  try {
    const answer = await fetch(`https://graph.facebook.com/${env.META_GRAPH_API_VERSION || 'v25.0'}/${env.META_PIXEL_ID || '1715625702927911'}/events?access_token=${env.META_ACCESS_TOKEN}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (answer.ok) return NextResponse.json({ success: true, capiStatus: 'sent' });
    const { error } = await answer.json().catch(() => ({}));
    console.error('[track-view] Meta refused', eventName, answer.status, error?.code, error?.message);
  } catch (error) {
    console.error('[track-view] Meta did not answer', eventName, String(error));
  }
  return refuse(502);
}
