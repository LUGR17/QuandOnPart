const DEVICE_TOKEN_KEY = 'quandonpart.deviceToken.v1';

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Jeton anonyme propre à cette installation. Il ne contient ni nom ni
 * identifiant publicitaire. Côté serveur, seul son hash SHA-256 est conservé.
 */
export function getOrCreateDeviceToken(): string {
  const existing = localStorage.getItem(DEVICE_TOKEN_KEY);
  if (existing && existing.length >= 32) return existing;
  const token = randomToken();
  localStorage.setItem(DEVICE_TOKEN_KEY, token);
  return token;
}

export function createId(prefix = 'id'): string {
  if ('randomUUID' in crypto) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${randomToken().slice(0, 24)}`;
}
