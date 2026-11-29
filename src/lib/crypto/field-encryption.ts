import crypto from 'crypto';

/**
 * AES-256-GCM field-level encryption for sensitive values (KYC numbers and
 * documents) stored in MongoDB.
 *
 * Stored format: `enc:v1:<iv>:<authTag>:<ciphertext>` (all base64).
 * Values without the prefix are treated as legacy plaintext so records
 * written before encryption was introduced remain readable.
 */

const PREFIX = 'enc:v1:';
const DEV_FALLBACK_KEY = 'nexushr-dev-kyc-encryption-key-not-for-production';

function getKey(): Buffer {
  const configured =
    process.env.KYC_ENCRYPTION_KEY ||
    (process.env.NODE_ENV !== 'production' ? DEV_FALLBACK_KEY : '');
  if (!configured) {
    throw new Error('KYC_ENCRYPTION_KEY is not configured');
  }

  // Accept a base64-encoded 32-byte key directly; otherwise derive one.
  const decoded = Buffer.from(configured, 'base64');
  if (decoded.length === 32 && decoded.toString('base64') === configured) {
    return decoded;
  }
  return crypto.createHash('sha256').update(configured, 'utf8').digest();
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptField(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptField(stored: string | null | undefined): string {
  if (!stored) return '';
  if (!isEncrypted(stored)) return stored; // legacy plaintext

  const [ivB64, tagB64, ctB64] = stored.slice(PREFIX.length).split(':');
  if (!ivB64 || !tagB64 || ctB64 === undefined) {
    throw new Error('Malformed encrypted field');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getKey(),
    Buffer.from(ivB64, 'base64')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(ctB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

/** Encrypts a value unless it is already encrypted (idempotent). */
export function ensureEncrypted(value: string): string {
  if (!value) return '';
  return isEncrypted(value) ? value : encryptField(value);
}
