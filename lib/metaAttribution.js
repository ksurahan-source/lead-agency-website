export const FBC_COOKIE_NAME = '_fbc';
export const FBP_COOKIE_NAME = '_fbp';

const safelyDecode = (value) => {
  if (!value) return undefined;

  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const getCookieFromString = (cookieHeader, name) => {
  const value = cookieHeader
    ?.split(';')
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);

  return safelyDecode(value);
};
