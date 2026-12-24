import { FAMILY, FAMILY_TWO } from './measureRules.js';

export const sha256 = async (text) => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
};

// Meta wants the given name and the family name apart, in lower case, without marks. What may be a shop's name is left out.
function nameParts(name) {
  const words = typeof name === 'string' ? name.trim() : '', korean = words.replace(/\s/g, '');
  const cut = FAMILY_TWO.includes(korean.slice(0, 2)) && korean.length > 2 ? 2 : FAMILY.includes(korean[0]) ? 1 : 0;
  if (cut && /^[가-힣]+$/.test(korean) && korean.length > cut && korean.length <= cut + 2) return { given: korean.slice(cut), family: korean.slice(0, cut) };
  if (!/^[a-z][a-z'. -]*$/i.test(words)) return {};
  const parts = words.toLowerCase().replace(/['.-]/g, '').split(/\s+/);
  return parts.length > 1 ? { given: parts.slice(0, -1).join(' '), family: parts.at(-1) } : { given: parts[0] };
}

// Meta matches on the hash of a lower-case address and of digits with the country code.
export async function hashedContact({ name, email, phone } = {}) {
  const { given, family } = nameParts(name);
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const digits = typeof phone === 'string' ? phone.replace(/[^0-9]/g, '') : '';
  const full = digits.startsWith('82') && digits.length >= 11 ? digits : digits && `82${digits.replace(/^0/, '')}`;
  return {
    ...(address && { em: [await sha256(address)] }),
    ...(full && { ph: [await sha256(full)] }),
    ...(given && { fn: [await sha256(given)] }),
    ...(family && { ln: [await sha256(family)] }),
  };
}
