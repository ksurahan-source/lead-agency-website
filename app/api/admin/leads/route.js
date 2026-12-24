import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { ADMIN_RESPONSE_HEADERS, refuseUnlessAdmin } from '@/lib/adminAuth';

export const runtime = 'edge';

const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env;
  }
};

export async function GET(request) {
  try {
    const env = getEnv();
    const refusal = await refuseUnlessAdmin(request, env);
    if (refusal) return refusal;

    const DB = env.DB;

    if (!DB) {
      return NextResponse.json({ message: 'Database not found' }, { status: 500 });
    }

    const { results } = await DB.prepare(`
      SELECT * FROM leads ORDER BY created_at DESC
    `).all();

    return NextResponse.json(results, { headers: ADMIN_RESPONSE_HEADERS });
  } catch (error) {
    console.error('[Admin API Error]', error);
    return NextResponse.json({ message: 'Server error' }, { status: 500 });
  }
}
