export const sha256 = async (text) => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
};

// Meta matches on the hash of a lower-case address and of digits with the country code.
export async function hashedContact({ email, phone } = {}) {
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const digits = typeof phone === 'string' ? phone.replace(/[^0-9]/g, '') : '';
  const full = digits.startsWith('82') && digits.length >= 11 ? digits : digits && `82${digits.replace(/^0/, '')}`;
  return {
    ...(address && { em: [await sha256(address)] }),
    ...(full && { ph: [await sha256(full)] }),
  };
}
