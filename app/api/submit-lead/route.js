import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';

export const runtime = 'edge';

// ── env 헬퍼: Edge Runtime에서는 getRequestContext().env 에서 읽어야 함
const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env; // local npm run dev fallback
  }
};

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      name,
      email,
      phone,
      company,
      inquiry,
      source,
    } = body;

    if (!name || !email || !phone) {
      return NextResponse.json({ message: '필수 항목이 누락되었습니다.' }, { status: 400 });
    }

    const env = getEnv();

    const eventId = crypto.randomUUID();

    // ── 1. 리드 저장 (D1)
    const DB = env.DB;
    if (!DB) {
      console.error('[Lead DB Error]', 'DB binding is not configured');
      return NextResponse.json({ message: '리드 저장소가 설정되지 않았습니다.' }, { status: 503 });
    }

    await DB.prepare(`
      INSERT INTO leads (id, name, email, phone, company, inquiry, status, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'new', ?, datetime('now'))
    `).bind(eventId, name, email, phone, company || '', inquiry || '', source || 'hi-op').run();

    console.log('[NEW LEAD]', eventId);

    // Meta is told by /api/track-view, which the page calls with this id once the visitor has agreed to cookies.
    return NextResponse.json({ success: true, eventId });

  } catch (error) {
    console.error('[API Error]', error);
    return NextResponse.json({ message: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
