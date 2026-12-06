import lighthouse from "@lighthouse-web3/sdk";
import { assertSensitiveUploadsEnabled } from "../security/uploadGuard";
import {
  createOpaqueCiphertextFile,
  decryptIpfsPayload,
  encryptFileForIpfs,
  type EncryptedFileMetadata,
} from "./fileEncryption";
import {
  unwrapFileKeyWithLit,
  wrapFileKeyWithLit,
  type LitCryptoAdapter,
  type LitNetworkName,
  type WalletSignerLike,
  type WrappedKeyEnvelope,
} from "./litAccessControl";

export interface EncryptedIpfsReference {
  v: 1;
  cid: string;
  wrappedKey: WrappedKeyEnvelope;
}

export type IpfsUploader = (opaqueCiphertextFile: File) => Promise<string>;
export type IpfsFetcher = (cid: string) => Promise<Uint8Array>;

async function defaultLighthouseUploader(opaqueCiphertextFile: File): Promise<string> {
  const apiKey = process.env.NEXT_PUBLIC_LIGHTHOUSE_API_KEY;
  if (!apiKey) {
    throw new Error("Lighthouse API key is not configured.");
  }
  const output = await lighthouse.upload([opaqueCiphertextFile], apiKey, false, undefined);
  const hash = output?.data?.Hash;
  if (!hash) {
    throw new Error("Lighthouse upload failed to return a CID.");
  }
  return hash;
}

async function defaultIpfsFetcher(cid: string): Promise<Uint8Array> {
  const gateway =
    process.env.NEXT_PUBLIC_IPFS_GATEWAY || "https://gateway.lighthouse.storage/ipfs";
  const response = await fetch(`${gateway}/${encodeURIComponent(cid)}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch encrypted record from IPFS (HTTP ${response.status}).`);
  }
  const buf = await response.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Encrypts a File client-side (AES-256-GCM), wraps the per-file key with Lit identity ACCs,
 * wipes the plaintext key from memory, and uploads ONLY the opaque ciphertext to IPFS.
 */
export async function encryptAndUploadToIpfs(
  file: File,
  authorizedAddresses: string[],
  options?: {
    chain?: string;
    litNetwork?: LitNetworkName;
    litAdapter?: LitCryptoAdapter;
    uploader?: IpfsUploader;
  }
): Promise<EncryptedIpfsReference> {
  assertSensitiveUploadsEnabled();

  const encrypted = await encryptFileForIpfs(file);
  let wrappedKey: WrappedKeyEnvelope;
  try {
    wrappedKey = await wrapFileKeyWithLit(encrypted.rawKeyBytes, authorizedAddresses, {
      chain: options?.chain,
      litNetwork: options?.litNetwork,
      adapter: options?.litAdapter,
    });
  } finally {
    encrypted.zeroKey();
  }

  const opaqueFile = createOpaqueCiphertextFile(encrypted.envelope);
  const upload = options?.uploader ?? defaultLighthouseUploader;
  const cid = await upload(opaqueFile);

  return {
    v: 1,
    cid,
    wrappedKey,
  };
}

export interface DecryptedRecordHandle {
  metadata: EncryptedFileMetadata;
  bytes: Uint8Array;
  /** Creates a browser-local Blob URL; caller MUST call revoke() when done. */
  createBlobUrl: () => { url: string; revoke: () => void };
}

/**
 * Fetches ciphertext by CID, unwraps the per-file AES key via Lit identity ACCs,
 * decrypts and authenticates in-browser, and returns a revocable Blob URL factory.
 */
export async function fetchAndDecryptFromIpfs(
  referenceOrJson: string | EncryptedIpfsReference,
  signer: WalletSignerLike,
  options?: {
    litAdapter?: LitCryptoAdapter;
    fetcher?: IpfsFetcher;
  }
): Promise<DecryptedRecordHandle> {
  const ref: EncryptedIpfsReference =
    typeof referenceOrJson === "string"
      ? (JSON.parse(referenceOrJson) as EncryptedIpfsReference)
      : referenceOrJson;

  if (!ref || ref.v !== 1 || !ref.cid || !ref.wrappedKey) {
    throw new Error("Invalid encrypted IPFS reference.");
  }

  const fetcher = options?.fetcher ?? defaultIpfsFetcher;
  const ciphertextBytes = await fetcher(ref.cid);
  const rawKeyBytes = await unwrapFileKeyWithLit(ref.wrappedKey, signer, {
    adapter: options?.litAdapter,
  });

  try {
    const decrypted = await decryptIpfsPayload(ciphertextBytes, rawKeyBytes);
    return {
      metadata: decrypted.metadata,
      bytes: decrypted.bytes,
      createBlobUrl: () => {
        const blob = new Blob([decrypted.bytes], {
          type: decrypted.metadata.mimeType || "application/octet-stream",
        });
        const url = URL.createObjectURL(blob);
        return {
          url,
          revoke: () => URL.revokeObjectURL(url),
        };
      },
    };
  } finally {
    rawKeyBytes.fill(0);
  }
}
