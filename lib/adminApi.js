import { ADMIN_PASSWORD_HEADER } from './adminHeader.js';

const HEADER_SAFE = /^[\x21-\x7e]+( +[\x21-\x7e]+)*$/;

export async function fetchAdminJson(path, password, change) {
  const value = password.trim();
  if (!HEADER_SAFE.test(value)) {
    throw new Error('비밀번호는 영문, 숫자, 기호로 입력하세요.');
  }

  const res = await fetch(path, {
    cache: 'no-store',
    headers: { [ADMIN_PASSWORD_HEADER]: value },
    ...(change && { method: 'PATCH', body: JSON.stringify(change) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `요청 실패 (${res.status})`);
  }
  return data;
}
