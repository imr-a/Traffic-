const TOKEN_KEY = 'token';
const USER_KEY = 'user';

// JWTs are base64url encoded.  This client-side check is only used to avoid
// rendering protected views with a token that the API will reject; the API
// remains the authority for validating signatures and permissions.
const decodeJwtPayload = (token) => {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
};

export const isTokenUsable = (token) => {
  if (!token) return false;
  const payload = decodeJwtPayload(token);
  // Tokens issued by this API always include an expiry. Treat malformed or
  // non-expiring values as unusable instead of sending them to protected APIs.
  return Boolean(payload && Number.isFinite(payload.exp) && payload.exp * 1000 > Date.now());
};

export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

export const getUsableToken = () => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!isTokenUsable(token)) {
    if (token) clearSession();
    return '';
  }
  return token;
};
