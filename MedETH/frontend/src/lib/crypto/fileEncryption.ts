export const ENVELOPE_MAGIC = new TextEncoder().encode("MCENC"); // 5 bytes
export const ENVELOPE_VERSION = 1;
export const ALG_AES_256_GCM = 1;
export const IV_LENGTH_BYTES = 12; // 96-bit NIST recommended IV for AES-GCM
export const KEY_LENGTH_BITS = 256;
export const HEADER_LENGTH_BYTES = 5 + 1 + 1 + 1 + IV_LENGTH_BYTES; // 20 bytes
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MiB cap for in-memory WebCrypto

export interface EncryptedFileMetadata {
  name: string;
  mimeType: string;
  size: number;
  encryptedAt: string;
}

export interface EncryptedFileResult {
  envelope: Uint8Array;
  rawKeyBytes: Uint8Array;
  iv: Uint8Array;
  /** Zeroes sensitive raw key bytes in memory after key wrapping completes. */
  zeroKey: () => void;
}

export interface DecryptedFileResult {
  bytes: Uint8Array;
  metadata: EncryptedFileMetadata;
}

function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle || !c.getRandomValues) {
    throw new Error("WebCrypto API (crypto.subtle) is unavailable in this environment.");
  }
  return c;
}

/**
 * Encodes [4-byte big-endian metadata length][UTF-8 metadata JSON][raw file bytes]
 * so file name, MIME type, and size remain confidential inside the ciphertext.
 */
function encodeInnerPayload(
  fileBytes: Uint8Array,
  metadata: EncryptedFileMetadata
): Uint8Array {
  const metaBytes = new TextEncoder().encode(JSON.stringify(metadata));
  const inner = new Uint8Array(4 + metaBytes.length + fileBytes.length);
  const view = new DataView(inner.buffer, inner.byteOffset, inner.byteLength);
  view.setUint32(0, metaBytes.length, false);
  inner.set(metaBytes, 4);
  inner.set(fileBytes, 4 + metaBytes.length);
  return inner;
}

function decodeInnerPayload(inner: Uint8Array): DecryptedFileResult {
  if (inner.length < 4) {
    throw new Error("Decryption failed: malformed inner payload.");
  }
  const view = new DataView(inner.buffer, inner.byteOffset, inner.byteLength);
  const metaLen = view.getUint32(0, false);
  if (metaLen === 0 || 4 + metaLen > inner.length) {
    throw new Error("Decryption failed: invalid metadata length.");
  }
  const metaBytes = inner.subarray(4, 4 + metaLen);
  const metadata = JSON.parse(new TextDecoder().decode(metaBytes)) as EncryptedFileMetadata;
  const bytes = inner.slice(4 + metaLen);
  return { bytes, metadata };
}

/**
 * Encrypts file bytes client-side using AES-256-GCM with a fresh random 256-bit key
 * and a fresh random 96-bit IV. Never reuses an IV with a key.
 */
export async function encryptBytesForIpfs(
  fileBytes: Uint8Array,
  metadata: Omit<EncryptedFileMetadata, "size" | "encryptedAt">
): Promise<EncryptedFileResult> {
  if (fileBytes.byteLength > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `File size (${fileBytes.byteLength} bytes) exceeds maximum supported size (${MAX_FILE_SIZE_BYTES} bytes).`
    );
  }
  const webCrypto = getWebCrypto();
  const iv = webCrypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));

  const header = new Uint8Array(HEADER_LENGTH_BYTES);
  header.set(ENVELOPE_MAGIC, 0);
  header[5] = ENVELOPE_VERSION;
  header[6] = ALG_AES_256_GCM;
  header[7] = IV_LENGTH_BYTES;
  header.set(iv, 8);

  const key = await webCrypto.subtle.generateKey(
    { name: "AES-GCM", length: KEY_LENGTH_BITS },
    true,
    ["encrypt", "decrypt"]
  );

  const exportedKey = await webCrypto.subtle.exportKey("raw", key);
  const rawKeyBytes = new Uint8Array(exportedKey);

  const innerPayload = encodeInnerPayload(fileBytes, {
    name: metadata.name,
    mimeType: metadata.mimeType || "application/octet-stream",
    size: fileBytes.byteLength,
    encryptedAt: new Date().toISOString(),
  });

  const ciphertextBuf = await webCrypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: header, tagLength: 128 },
    key,
    innerPayload
  );
  const ciphertext = new Uint8Array(ciphertextBuf);

  const envelope = new Uint8Array(HEADER_LENGTH_BYTES + ciphertext.length);
  envelope.set(header, 0);
  envelope.set(ciphertext, HEADER_LENGTH_BYTES);

  // Best-effort zeroing of plaintext buffer
  innerPayload.fill(0);

  return {
    envelope,
    rawKeyBytes,
    iv,
    zeroKey: () => {
      rawKeyBytes.fill(0);
    },
  };
}

export async function encryptFileForIpfs(file: File): Promise<EncryptedFileResult> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  try {
    return await encryptBytesForIpfs(bytes, {
      name: file.name,
      mimeType: file.type || "application/octet-stream",
    });
  } finally {
    bytes.fill(0);
  }
}

/**
 * Decrypts a versioned AES-256-GCM envelope and fails closed on tampering or wrong key.
 */
export async function decryptIpfsPayload(
  envelope: Uint8Array,
  rawKeyBytes: Uint8Array
): Promise<DecryptedFileResult> {
  const webCrypto = getWebCrypto();

  if (envelope.byteLength <= HEADER_LENGTH_BYTES + 16) {
    throw new Error("Decryption failed: encrypted payload is truncated.");
  }

  for (let i = 0; i < ENVELOPE_MAGIC.length; i++) {
    if (envelope[i] !== ENVELOPE_MAGIC[i]) {
      throw new Error("Decryption failed: invalid envelope magic header.");
    }
  }
  if (envelope[5] !== ENVELOPE_VERSION) {
    throw new Error(`Decryption failed: unsupported envelope version ${envelope[5]}.`);
  }
  if (envelope[6] !== ALG_AES_256_GCM) {
    throw new Error(`Decryption failed: unsupported algorithm ${envelope[6]}.`);
  }
  const ivLen = envelope[7];
  if (ivLen !== IV_LENGTH_BYTES) {
    throw new Error(`Decryption failed: invalid IV length ${ivLen}.`);
  }
  if (rawKeyBytes.byteLength !== 32) {
    throw new Error("Decryption failed: key must be 256 bits (32 bytes).");
  }

  const header = envelope.subarray(0, HEADER_LENGTH_BYTES);
  const iv = envelope.subarray(8, 8 + IV_LENGTH_BYTES);
  const ciphertext = envelope.subarray(HEADER_LENGTH_BYTES);

  const key = await webCrypto.subtle.importKey(
    "raw",
    rawKeyBytes,
    { name: "AES-GCM", length: KEY_LENGTH_BITS },
    false,
    ["decrypt"]
  );

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await webCrypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: header, tagLength: 128 },
      key,
      ciphertext
    );
  } catch {
    throw new Error("Decryption failed: authentication tag mismatch (wrong key or tampered ciphertext).");
  }

  const inner = new Uint8Array(plaintextBuf);
  try {
    return decodeInnerPayload(inner);
  } finally {
    inner.fill(0);
  }
}

/**
 * Wraps ciphertext in an opaque Blob/File with no PII in the filename or MIME type.
 */
export function createOpaqueCiphertextFile(envelope: Uint8Array): File {
  return new File([envelope], "encrypted-record.bin", {
    type: "application/octet-stream",
  });
}
