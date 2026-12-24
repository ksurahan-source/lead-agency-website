import { COOKIE, HOSTS, REFUSED, TAILS } from './measureRules.js';
import { getCookieFromString } from './metaAttribution.js';

// Said yes in the cookie window every public page shares.
export const agreed = (headers) => getCookieFromString(headers.get('cookie'), COOKIE) === 'yes' && !getCookieFromString(headers.get('cookie'), REFUSED) && headers.get('sec-gpc') !== '1';

export const fromOurPage = (origin) => HOSTS.some((host) => origin === `https://${host}`);

// Only ad tails may stay on an address; the rules live in landing/track.
export function cleanAddress(address) {
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || !/(^|\.)hi-ob\.com$/.test(url.hostname)) return 'https://hi-ob.com/';
    for (const key of [...url.searchParams.keys()]) if (!TAILS.includes(key)) url.searchParams.delete(key);
    url.hash = '';
    return url.href;
  } catch {
    return 'https://hi-ob.com/';
  }
}
