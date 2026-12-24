import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { ADMIN_RESPONSE_HEADERS, refuseUnlessAdmin } from '@/lib/adminAuth';
import { adResults } from '@/lib/adResults';
import { STAGE_EVENTS, buildLeadStageEvent } from '@/lib/metaLeadStages';
import { sendToMeta } from '@/lib/metaSend';

export const runtime = 'edge';

const MOST_WON = 1_000_000_000;

// ── env 헬퍼: Edge Runtime에서는 getRequestContext().env 에서 읽어야 함
const getEnv = () => {
  try {
    return getRequestContext().env;
  } catch {
    return process.env; // local fallback
  }
};

// Tells Meta of a step. True when Meta took it, null when there was nothing to tell.
const tellStage = async (lead, status, env, payment) => {
  const accessToken = env.META_ACCESS_TOKEN || env.META_LEADS_TOKEN;
  if (!accessToken || !STAGE_EVENTS[status]) return null;
  const payload = await buildLeadStageEvent(lead, status, { payment });
  return payload && sendToMeta({ ...env, META_ACCESS_TOKEN: accessToken }, payload.data[0]);
};

// Keeps a payment under the number the screen gave it, so pressing twice is one payment.
const keepPayment = async (DB, lead, { paymentId, amount }) => {
  await DB.prepare('INSERT OR IGNORE INTO payments (id, lead_id, amount) VALUES (?, ?, ?)').bind(paymentId, lead.id, amount).run();
  return DB.prepare('SELECT * FROM payments WHERE id = ? AND lead_id = ?').bind(paymentId, lead.id).first();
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
    // 광고별 숫자나 입금 표가 고장 나도 접수 목록은 보여 준다.
    const rows = (sql) => DB.prepare(sql).all().then((r) => r.results ?? []).catch((error) => { console.error('[ads] not read', String(error)); return []; });
    const [acts, payments] = await Promise.all([
      rows("SELECT event, campaign, ad, sum(n) n FROM acts WHERE day >= date('now', '+9 hours', '-30 days') GROUP BY event, campaign, ad"),
      rows("SELECT p.*, l.ad_source, p.paid_at >= datetime('now', '-30 days') is_recent FROM payments p JOIN leads l ON l.id = p.lead_id"),
    ]);
    const paid = payments.reduce((sums, { lead_id: id, amount }) => ({ ...sums, [id]: (sums[id] ?? 0) + amount }), {});
    const leads = results.map((lead) => (paid[lead.id] ? { ...lead, paid_amount: paid[lead.id] } : lead));

    return NextResponse.json({ leads, ads: adResults(acts, payments.filter((p) => p.is_recent)) }, { headers: ADMIN_RESPONSE_HEADERS });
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

    const { id, status, amount, paymentId } = await request.json();
    const isPaid = STAGE_EVENTS[status] === 'Purchase';
    if (isPaid && !(Number.isInteger(amount) && amount > 0 && amount <= MOST_WON && /^[\w-]{8,64}$/.test(paymentId ?? ''))) {
      return NextResponse.json({ message: '받은 금액을 원 단위 숫자로 적어 주세요.' }, { status: 400 });
    }
    const DB = getDb(env);

    const result = await DB.prepare(
      "UPDATE leads SET status = ?, updated_at = datetime('now') WHERE id = ?"
    ).bind(status, id).run();

    if (!(result.meta?.changes ?? result.changes)) {
      return NextResponse.json({ message: '리드를 찾을 수 없습니다.' }, { status: 404 });
    }

    const lead = await DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();

    const payment = isPaid ? await keepPayment(DB, lead, { paymentId, amount }) : undefined;
    const told = payment?.told ? true : await tellStage(lead, status, env, payment);
    if (payment && told && !payment.told) await DB.prepare('UPDATE payments SET told = 1 WHERE id = ?').bind(paymentId).run();

    return NextResponse.json({ success: true, lead, told }, { headers: ADMIN_RESPONSE_HEADERS });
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
