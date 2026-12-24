import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { ADMIN_RESPONSE_HEADERS, refuseUnlessAdmin } from '@/lib/adminAuth';
import { adResults } from '@/lib/adResults';
import { STAGE_EVENTS, buildLeadStageEvent, sendLeadStageEvent } from '@/lib/metaLeadStages';

export const runtime = 'edge';

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const MOST_WON = 1_000_000_000;

// ── env 헬퍼: Edge Runtime에서는 getRequestContext().env 에서 읽어야 함
const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env; // local fallback
  }
};

// Helper to emit lead stage events to Meta (fire-and-forget)
const emitLeadStageEvent = async (lead, newStatus, env) => {
  try {
    // Only emit if Meta is configured and status is in the map
    const accessToken = env.META_ACCESS_TOKEN || env.META_LEADS_TOKEN;
    if (!accessToken || !STAGE_EVENTS[newStatus]) {
      return;
    }

    const pixelId = env.META_PIXEL_ID || '1715625702927911';
    const graphVersion = env.META_GRAPH_API_VERSION || 'v25.0';

    const payload = await buildLeadStageEvent(lead, newStatus, {
      testEventCode: env.META_TEST_EVENT_CODE,
    });

    if (!payload) {
      return;
    }

    await sendLeadStageEvent(payload, {
      pixelId,
      accessToken,
      graphVersion,
    });
  } catch (err) {
    // Fire-and-forget: only warn, never affect response
    console.warn('[Lead Stage Event Error]', err);
  }
};

const getDb = (env) => {
  if (!env.DB) {
    throw new Error('DB binding is not configured');
  }

  return env.DB;
};

// GET /api/leads — 리드 목록 조회
export async function GET(request) {
  try {
    const env = getEnv();

    const refusal = await refuseUnlessAdmin(request, env);
    if (refusal) return refusal;

    const DB = getDb(env);
    const { results } = await DB.prepare(
      'SELECT * FROM leads ORDER BY created_at DESC'
    ).all();
    // 광고별 숫자가 고장 나도 접수 목록은 보여 준다.
    const acts = await DB.prepare("SELECT event, campaign, ad, sum(n) n FROM acts WHERE day >= date('now', '+9 hours', '-30 days') GROUP BY event, campaign, ad").all()
      .then((r) => r.results).catch((error) => { console.error('[acts] not read', String(error)); return []; });
    const recent = results.filter((lead) => Date.now() - Date.parse(`${lead.created_at}Z`.replace(' ', 'T')) < MONTH_MS);

    return NextResponse.json({ leads: results, ads: adResults(acts ?? [], recent) }, { headers: ADMIN_RESPONSE_HEADERS });
  } catch (error) {
    console.error('[Leads API Error]', error);
    return NextResponse.json({ message: '리드 목록을 불러오지 못했습니다.' }, { status: 500 });
  }
}

// PATCH /api/leads — 리드 상태 업데이트
export async function PATCH(request) {
  try {
    const env = getEnv();

    const refusal = await refuseUnlessAdmin(request, env);
    if (refusal) return refusal;

    const { id, status, amount } = await request.json();
    const isPaid = STAGE_EVENTS[status] === 'Purchase';
    if (isPaid && !(Number.isInteger(amount) && amount > 0 && amount <= MOST_WON)) {
      return NextResponse.json({ message: '받은 금액을 원 단위 숫자로 적어 주세요.' }, { status: 400 });
    }
    const DB = getDb(env);

    const result = await DB.prepare(
      "UPDATE leads SET status = ?, paid_amount = coalesce(?, paid_amount), updated_at = datetime('now') WHERE id = ?"
    ).bind(status, isPaid ? amount : null, id).run();

    if (!(result.meta?.changes ?? result.changes)) {
      return NextResponse.json({ message: '리드를 찾을 수 없습니다.' }, { status: 404 });
    }

    const lead = await DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();

    // Fire-and-forget: emit lead stage event to Meta (never blocks response)
    await emitLeadStageEvent(lead, status, env).catch(() => {});

    return NextResponse.json({ success: true, lead }, { headers: ADMIN_RESPONSE_HEADERS });
  } catch (error) {
    console.error('[Leads API Error]', error);
    return NextResponse.json({ message: '리드 상태를 업데이트하지 못했습니다.' }, { status: 500 });
  }
}

// DELETE /api/leads — 리드 삭제
export async function DELETE(request) {
  try {
    const env = getEnv();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    const refusal = await refuseUnlessAdmin(request, env);
    if (refusal) return refusal;

    const DB = getDb(env);
    await DB.prepare('DELETE FROM leads WHERE id = ?').bind(id).run();

    return NextResponse.json({ success: true }, { headers: ADMIN_RESPONSE_HEADERS });
  } catch (error) {
    console.error('[Leads API Error]', error);
    return NextResponse.json({ message: '리드를 삭제하지 못했습니다.' }, { status: 500 });
  }
}
