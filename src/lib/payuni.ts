import crypto from 'crypto';

/**
 * Builds a URL-encoded query string preserving insertion order,
 * matching PAYUNi's EncryptInfo plaintext specification.
 */
export function createPayUniQueryString(data: Record<string, string | number>): string {
  return Object.keys(data)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(data[key]))}`)
    .join('&');
}

/**
 * AES-256-GCM encryption for PAYUNi EncryptInfo.
 */
export function encryptPayUni(plaintext: string, key: string, iv: Buffer): string {
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let cipherText = cipher.update(plaintext, 'utf8', 'base64');
  cipherText += cipher.final('base64');
  const tag = cipher.getAuthTag().toString('base64');
  return Buffer.from(`${cipherText}:::${tag}`).toString('hex').trim();
}

/**
 * AES-256-GCM decryption for PAYUNi EncryptInfo.
 */
export function decryptPayUni(encryptStr: string, key: string, iv: Buffer): string {
  const hexDecoded = Buffer.from(encryptStr, 'hex').toString('utf8');
  const parts = hexDecoded.split(':::');
  if (parts.length !== 2) {
    throw new Error('Invalid PAYUNi encrypted payload format.');
  }
  const [encryptData, tag] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  let decipherText = decipher.update(encryptData, 'base64', 'utf8');
  decipherText += decipher.final('utf8');
  return decipherText;
}

/**
 * PAYUNi SHA256 HashInfo signature.
 */
export function signPayUni(encryptStr: string, key: string, iv: string): string {
  return crypto
    .createHash('sha256')
    .update(`${key}${encryptStr}${iv}`)
    .digest('hex')
    .toUpperCase();
}

/**
 * Constant-time verification of PAYUNi HashInfo signature.
 */
export function verifyPayUniHash(encryptStr: string, hashInfo: string, key: string, iv: string): boolean {
  const expected = signPayUni(encryptStr, key, iv);
  const actual = String(hashInfo || '').trim().toUpperCase();
  if (!actual || actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(expected, 'utf8'));
}

/**
 * Derives PAYUNi API origin (sandbox vs production) from PAYUNI_API_URL.
 */
export function getPayUniApiOrigin(): string {
  const apiUrl = (process.env.PAYUNI_API_URL || '').trim();
  if (apiUrl) {
    try {
      return new URL(apiUrl).origin;
    } catch {
      // fall through
    }
  }
  return 'https://api.payuni.com.tw';
}

/**
 * Builds a deterministic, PAYUNi-compliant CreditToken identifier for a Firebase user.
 * Allowed format by PAYUNi spec: [A-Za-z0-9@.#$%_-+], max length 150/200.
 */
export function getPayUniCreditTokenForUser(userId: string): string {
  const sanitized = String(userId || '').replace(/[^A-Za-z0-9@.#$%_\-+]/g, '');
  return `pcarder_${sanitized}`.slice(0, 120);
}

/**
 * Posts an encrypted request to a PAYUNi server-to-server JSON/form API
 * (e.g. /api/credit_bind/query, /api/credit_bind/cancel) and decrypts the response.
 */
export async function callPayUniTokenApi(
  endpointPath: string,
  payload: Record<string, string | number>,
  version = '1.0'
): Promise<{
  status: string;
  decrypted: Record<string, any> | null;
  raw: Record<string, any>;
}> {
  const hashKey = process.env.PAYUNI_HASH_KEY;
  const hashIV = process.env.PAYUNI_HASH_IV;
  const merchantId = process.env.PAYUNI_MERCHANT_ID;

  if (!hashKey || !hashIV || !merchantId) {
    throw new Error('Missing required PAYUNi environment variables.');
  }

  const ivBuffer = Buffer.from(hashIV, 'utf8');
  const fullPayload: Record<string, string | number> = {
    MerID: merchantId,
    ...payload,
    Timestamp: Math.floor(Date.now() / 1000),
  };

  const plaintext = createPayUniQueryString(fullPayload);
  const encryptInfo = encryptPayUni(plaintext, hashKey, ivBuffer);
  const hashInfo = signPayUni(encryptInfo, hashKey, hashIV);

  const formBody = new URLSearchParams({
    MerID: merchantId,
    Version: version,
    EncryptInfo: encryptInfo,
    HashInfo: hashInfo,
  });

  const url = `${getPayUniApiOrigin()}${endpointPath}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'payuni',
    },
    body: formBody.toString(),
    cache: 'no-store',
  });

  const rawText = await response.text();
  let raw: Record<string, any> = {};
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new Error(`PAYUNi API returned non-JSON response (HTTP ${response.status}).`);
  }

  let decrypted: Record<string, any> | null = null;
  if (raw.EncryptInfo && typeof raw.EncryptInfo === 'string') {
    if (!raw.HashInfo || typeof raw.HashInfo !== 'string' || !verifyPayUniHash(raw.EncryptInfo, raw.HashInfo, hashKey, hashIV)) {
      throw new Error('PAYUNi API response signature verification failed.');
    }
    const decryptedText = decryptPayUni(raw.EncryptInfo, hashKey, ivBuffer);
    try {
      decrypted = JSON.parse(decryptedText);
    } catch {
      const params = new URLSearchParams(decryptedText);
      const parsed: Record<string, any> = {};
      params.forEach((v, k) => {
        parsed[k] = v;
      });
      decrypted = parsed;
    }
  }

  return {
    status: String(decrypted?.Status || raw.Status || 'ERROR'),
    decrypted,
    raw,
  };
}
