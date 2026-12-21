import crypto from 'node:crypto';

const ENC_PREFIX = 'enc:v1:';
const HKDF_INFO = Buffer.from('etch-user-data-v1', 'utf8');
const EMAIL_HMAC_INFO = Buffer.from('etch-email-index-v1', 'utf8');
const OTP_HMAC_INFO = Buffer.from('etch-otp-hash-v1', 'utf8');

let cachedMasterKey = null;

function resolveMasterKey() {
  if (cachedMasterKey) return cachedMasterKey;

  const raw = (process.env.ETCH_ENCRYPTION_KEY || '').trim();
  if (raw) {
    // Accept 64-char hex (32 bytes) or 32-byte base64 or arbitrary strong passphrase hashed via SHA-256
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      cachedMasterKey = Buffer.from(raw, 'hex');
      return cachedMasterKey;
    }
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32) {
      cachedMasterKey = b64;
      return cachedMasterKey;
    }
    cachedMasterKey = crypto.createHash('sha256').update(raw, 'utf8').digest();
    return cachedMasterKey;
  }

  // On Vercel / production with Neon DB, refuse to run without an explicit encryption key
  if (process.env.VERCEL || (process.env.DATABASE_URL && process.env.NODE_ENV === 'production')) {
    throw new Error(
      'ETCH_ENCRYPTION_KEY environment variable is required to encrypt user data in Neon.'
    );
  }

  // Local development fallback key (deterministic per machine/app so local dev reloads stay readable)
  cachedMasterKey = crypto
    .createHash('sha256')
    .update('etch-local-dev-encryption-key-do-not-use-in-prod', 'utf8')
    .digest();
  return cachedMasterKey;
}

function deriveUserKey(userId) {
  const master = resolveMasterKey();
  return Buffer.from(
    crypto.hkdfSync('sha256', master, Buffer.from(String(userId), 'utf8'), HKDF_INFO, 32)
  );
}

export function hashUsernameLookup(username) {
  const normalized = String(username || '').trim().toLowerCase();
  const master = resolveMasterKey();
  const indexKey = Buffer.from(
    crypto.hkdfSync('sha256', master, Buffer.alloc(0), EMAIL_HMAC_INFO, 32)
  );
  return crypto.createHmac('sha256', indexKey).update(normalized, 'utf8').digest('hex');
}

export const hashEmailLookup = hashUsernameLookup;

export function encryptField(plaintext, userId) {
  const text = String(plaintext ?? '');
  if (text.length === 0) return '';

  const key = deriveUserKey(userId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(String(userId), 'utf8'));

  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptField(stored, userId) {
  const value = String(stored ?? '');
  if (value.length === 0) return '';
  if (!value.startsWith(ENC_PREFIX)) {
    return value;
  }

  const parts = value.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted payload.');
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');

  const key = deriveUserKey(userId);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(String(userId), 'utf8'));
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

export function generateOtpCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtpCode(email, purpose, code) {
  const master = resolveMasterKey();
  const otpKey = Buffer.from(
    crypto.hkdfSync('sha256', master, Buffer.alloc(0), OTP_HMAC_INFO, 32)
  );
  const payload = `${normalizeEmail(email)}:${String(purpose || '')}:${String(code || '').trim()}`;
  return crypto.createHmac('sha256', otpKey).update(payload, 'utf8').digest('hex');
}

export function verifyOtpCode(email, purpose, code, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const computed = hashOtpCode(email, purpose, code);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
