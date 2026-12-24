import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { FBP_COOKIE_NAME, getCookieFromString, resolveFbc } from '@/lib/metaAttribution';
import { hashedContact } from '@/lib/metaContact';

export const runtime = 'edge';

const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env;
  }
};

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      eventSourceUrl,
      fbc: clientFbc,
      fbp: clientFbp,
      fbclid,
      eventId,
      eventName = 'PageView',
      contentName,
      value,
      currency = 'KRW',
      email,
      phone,
    } = body;

    const clientIp = request.headers.get('CF-Connecting-IP')
      || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    const userAgent = request.headers.get('user-agent');
    const fbc = resolveFbc({
      cookieHeader: request.headers.get('cookie'),
      bodyFbc: clientFbc,
      bodyFbclid: fbclid,
      pageUrl: eventSourceUrl,
      referer: request.headers.get('referer'),
    });

    const fbp = getCookieFromString(request.headers.get('cookie'), FBP_COOKIE_NAME) || clientFbp;
    // A contact comes only with an order whose sender agreed to cookies, and leaves only hashed.
    const contact = eventName === 'Lead' ? await hashedContact({ email, phone }) : {};

    const env = getEnv();
    const PIXEL_ID = env.META_PIXEL_ID || '1715625702927911';
    const ACCESS_TOKEN = env.META_ACCESS_TOKEN;
    const GRAPH_API_VERSION = env.META_GRAPH_API_VERSION || 'v25.0';

    if (!ACCESS_TOKEN) {
      return NextResponse.json({ success: true, capiStatus: 'not_configured' });
    }

    const testEventCode = env.META_TEST_EVENT_CODE;

    const capiPayload = {
      ...(testEventCode && { test_event_code: testEventCode }),
      data: [{
        event_name: eventName,
        event_time: Math.floor(Date.now() / 1000),
        action_source: 'website',
        event_source_url: eventSourceUrl || 'https://hi-ob.com',
        event_id: eventId,
        user_data: {
          ...(fbc && { fbc }),
          ...(fbp && { fbp }),
          ...(clientIp && { client_ip_address: clientIp }),
          ...(userAgent && { client_user_agent: userAgent }),
          ...contact,
        },
        custom_data: Object.fromEntries(
          Object.entries({
            content_name: contentName,
            value,
            currency,
          }).filter(([, entryValue]) => entryValue !== undefined)
        ),
      }],
    };

    const capiResponse = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${PIXEL_ID}/events?access_token=${ACCESS_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(capiPayload),
    });
    const capiBody = await capiResponse.json().catch(() => ({}));

    if (!capiResponse.ok) {
      console.error('[track-view CAPI Error]', {
        status: capiResponse.status,
        error: capiBody.error,
      });

      return NextResponse.json({ success: false, capiStatus: 'failed' }, { status: 502 });
    }

    return NextResponse.json({ success: true, capiStatus: 'sent' });
  } catch (error) {
    console.error('[track-view CAPI Error]', error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
