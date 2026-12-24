import { ADMIN_PASSWORD_HEADER } from './adminHeader.js';

// Admin responses hold customer data and the URL no longer varies by password,
// so no shared cache may ever store them.
export const ADMIN_RESPONSE_HEADERS = { 'Cache-Control': 'private, no-store' };

const sha256 = async (value) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

// Compares fixed-length digests, so timing reveals neither content nor length.
export async function secretsMatch(provided, expected) {
  if (!provided || !expected) return false;
  const [left, right] = await Promise.all([sha256(provided), sha256(expected)]);
  return left.reduce((diff, byte, index) => diff | (byte ^ right[index]), 0) === 0;
}

const refuse = (message, status) =>
  Response.json({ message }, { status, headers: ADMIN_RESPONSE_HEADERS });

// Returns the refusal response, or null when the request may proceed.
export async function refuseUnlessAdmin(request, env) {
  const expected = env.ADMIN_PASSWORD?.trim();
  if (!expected) {
    console.error('[Admin] ADMIN_PASSWORD is not configured');
    return refuse('관리자 비밀번호가 서버에 설정되지 않았습니다.', 503);
  }

  const provided = request.headers.get(ADMIN_PASSWORD_HEADER);
  return (await secretsMatch(provided, expected)) ? null : refuse('인증 실패', 401);
}
