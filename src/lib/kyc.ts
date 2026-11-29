import type { IEmployeeKyc, IKycDocument } from '@/models/EmployeeProfile';
import {
  decryptField,
  encryptField,
  ensureEncrypted,
} from '@/lib/crypto/field-encryption';

export { KYC_REVEAL_ROLES, canRevealKyc } from '@/lib/kyc-roles';

export function maskAadhaar(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return `XXXX XXXX ${digits.slice(-4)}`;
}

export function maskPan(value: string): string {
  if (!value) return '';
  return `${'X'.repeat(Math.max(0, value.length - 4))}${value.slice(-4)}`;
}

export interface PublicKycDocument {
  fileName: string;
  mimeType: string;
  uploadedAt: string | null;
}

export interface PublicKyc {
  aadhaarNumber: string;
  panNumber: string;
  isMasked: boolean;
  aadhaarCard: PublicKycDocument | null;
  panCard: PublicKycDocument | null;
}

function publicDoc(doc: IKycDocument | null | undefined): PublicKycDocument | null {
  if (!doc || !doc.fileName) return null;
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    uploadedAt: doc.uploadedAt ? new Date(doc.uploadedAt).toISOString() : null,
  };
}

/**
 * API-safe KYC view: never includes document bytes; ID numbers are
 * decrypted and returned in full only when `reveal` is true.
 */
export function serializeKyc(
  kyc: IEmployeeKyc | null | undefined,
  options: { reveal: boolean }
): PublicKyc {
  const aadhaar = decryptField(kyc?.aadhaarNumber);
  const pan = decryptField(kyc?.panNumber);
  return {
    aadhaarNumber: options.reveal ? aadhaar : maskAadhaar(aadhaar),
    panNumber: options.reveal ? pan : maskPan(pan),
    isMasked: !options.reveal,
    aadhaarCard: publicDoc(kyc?.aadhaarCard),
    panCard: publicDoc(kyc?.panCard),
  };
}

export interface KycDocumentInput {
  fileName: string;
  mimeType: string;
  dataUrl: string;
}

export interface KycInput {
  aadhaarNumber?: string;
  panNumber?: string;
  aadhaarCard?: KycDocumentInput | null;
  panCard?: KycDocumentInput | null;
}

function storeDoc(doc: KycDocumentInput): IKycDocument {
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    dataUrl: encryptField(doc.dataUrl),
    uploadedAt: new Date(),
  };
}

function keepDoc(doc: IKycDocument | null | undefined): IKycDocument | null {
  if (!doc || !doc.dataUrl) return null;
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    dataUrl: ensureEncrypted(doc.dataUrl),
    uploadedAt: doc.uploadedAt,
  };
}

/**
 * Merge a KYC update into the stored record and encrypt everything.
 * `undefined` fields keep the existing value, `null` documents are removed,
 * and legacy plaintext values are encrypted on the way through.
 */
export function buildStoredKyc(
  input: KycInput | undefined,
  existing?: IEmployeeKyc | null
): IEmployeeKyc {
  const aadhaar =
    input?.aadhaarNumber !== undefined
      ? input.aadhaarNumber
      : decryptField(existing?.aadhaarNumber);
  const pan =
    input?.panNumber !== undefined ? input.panNumber : decryptField(existing?.panNumber);

  const resolveDoc = (
    next: KycDocumentInput | null | undefined,
    prev: IKycDocument | null | undefined
  ) => (next === undefined ? keepDoc(prev) : next === null ? null : storeDoc(next));

  return {
    aadhaarNumber: aadhaar ? encryptField(aadhaar) : '',
    panNumber: pan ? encryptField(pan) : '',
    aadhaarCard: resolveDoc(input?.aadhaarCard, existing?.aadhaarCard),
    panCard: resolveDoc(input?.panCard, existing?.panCard),
  };
}

/** Decode a stored (encrypted or legacy) KYC document into raw bytes. */
export function readKycDocument(doc: IKycDocument): {
  fileName: string;
  mimeType: string;
  bytes: Buffer;
} | null {
  const dataUrl = decryptField(doc.dataUrl);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    bytes: Buffer.from(dataUrl.slice(commaIdx + 1), 'base64'),
  };
}

// ─── Upload content validation ───────────────────────────────────────

const MAGIC: Record<string, (b: Buffer) => boolean> = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) =>
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP',
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
};

export function normalizeKycMime(mime: string): string {
  const lower = mime.toLowerCase();
  return lower === 'image/jpg' ? 'image/jpeg' : lower;
}

/**
 * Returns an error message if the data URL's declared type or actual bytes
 * don't match the declared mimeType, otherwise null.
 */
export function validateKycDataUrl(mimeType: string, dataUrl: string): string | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) return 'Invalid file data';
  const declared = normalizeKycMime(mimeType);
  if (normalizeKycMime(match[1]) !== declared) {
    return 'File data does not match the declared file type';
  }
  const check = MAGIC[declared];
  if (!check) return 'Only PNG, JPG, WEBP, or PDF files are supported';
  const head = Buffer.from(match[2].slice(0, 64), 'base64');
  if (!check(head)) return 'File contents do not match the declared file type';
  return null;
}
