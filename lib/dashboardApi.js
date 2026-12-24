import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { ADMIN_RESPONSE_HEADERS, refuseUnlessAdmin } from './adminAuth.js';

const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env;
  }
};

export async function proxyDashboard(request, endpoint, { ttlSeconds = 60 } = {}) {
  const env = getEnv();
  const refusal = await refuseUnlessAdmin(request, env);
  if (refusal) return refusal;

  const base = env.DASHBOARD_API_URL;
  const token = env.DASHBOARD_API_TOKEN;

  if (!base || !token) {
    return NextResponse.json(
      { message: '대시보드 API가 설정되지 않았습니다.' },
      { status: 503 },
    );
  }

  const upstreamUrl = new URL(endpoint, base.endsWith('/') ? base : `${base}/`);
  const inboundParams = new URL(request.url).searchParams;
  for (const [k, v] of inboundParams.entries()) {
    if (k === 'pw') continue;
    upstreamUrl.searchParams.set(k, v);
  }

  let upstream;
  try {
    upstream = await fetch(upstreamUrl.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      cf: { cacheTtl: ttlSeconds, cacheEverything: true },
    });
  } catch (err) {
    return NextResponse.json(
      { message: '대시보드 API 호출 실패', detail: String(err) },
      { status: 502 },
    );
  }

  const text = await upstream.text();
  const headers = {
    'Content-Type': upstream.headers.get('content-type') || 'application/json',
    ...ADMIN_RESPONSE_HEADERS,
  };
  return new Response(text, { status: upstream.status, headers });
}
