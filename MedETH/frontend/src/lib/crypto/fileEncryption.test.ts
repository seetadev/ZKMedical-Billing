import { describe, it } from "vitest";
import assert from "node:assert/strict";
import {
  encryptBytesForIpfs,
  decryptIpfsPayload,
  createOpaqueCiphertextFile,
  HEADER_LENGTH_BYTES,
  MAX_FILE_SIZE_BYTES,
} from "./fileEncryption";

describe("fileEncryption (AES-256-GCM)", () => {
  it("round-trips bytes and metadata identically", async () => {
    const marker = "FAKE-AADHAAR-MARKER-0000-1111-2222";
    const plaintext = new TextEncoder().encode(`Document: ${marker}`);

    const encrypted = await encryptBytesForIpfs(plaintext, {
      name: "fake-aadhaar.pdf",
      mimeType: "application/pdf",
    });

    const decrypted = await decryptIpfsPayload(encrypted.envelope, encrypted.rawKeyBytes);
    assert.deepEqual(decrypted.bytes, plaintext);
    assert.equal(decrypted.metadata.name, "fake-aadhaar.pdf");
    assert.equal(decrypted.metadata.mimeType, "application/pdf");
    assert.equal(decrypted.metadata.size, plaintext.byteLength);

    encrypted.zeroKey();
    assert.equal(encrypted.rawKeyBytes.every((b) => b === 0), true);
  });

  it("ciphertext differs from plaintext and contains no plaintext or filename markers", async () => {
    const marker = "UNIQUE-PLAINTEXT-MARKER-987654321";
    const plaintext = new TextEncoder().encode(marker);

    const encrypted = await encryptBytesForIpfs(plaintext, {
      name: "aadhaar-card-secret.pdf",
      mimeType: "application/pdf",
    });

    const decodedText = new TextDecoder("latin1").decode(encrypted.envelope);
    assert.equal(decodedText.includes(marker), false);
    assert.equal(decodedText.includes("aadhaar-card-secret.pdf"), false);

    const opaqueFile = createOpaqueCiphertextFile(encrypted.envelope);
    assert.equal(opaqueFile.name, "encrypted-record.bin");
    assert.equal(opaqueFile.type, "application/octet-stream");
  });

  it("two encryptions of the same file produce different IVs and different ciphertexts", async () => {
    const plaintext = new TextEncoder().encode("FAKE-INVOICE-TOTAL-100");
    const enc1 = await encryptBytesForIpfs(plaintext, {
      name: "invoice.json",
      mimeType: "application/json",
    });
    const enc2 = await encryptBytesForIpfs(plaintext, {
      name: "invoice.json",
      mimeType: "application/json",
    });

    assert.notDeepEqual(enc1.iv, enc2.iv);
    assert.notDeepEqual(enc1.envelope, enc2.envelope);
  });

  it("tampered ciphertext (1 flipped byte) fails to decrypt", async () => {
    const plaintext = new TextEncoder().encode("FAKE-MEDICAL-REPORT");
    const enc = await encryptBytesForIpfs(plaintext, {
      name: "report.txt",
      mimeType: "text/plain",
    });

    const tampered = new Uint8Array(enc.envelope);
    tampered[HEADER_LENGTH_BYTES + 1] ^= 0xff;

    await assert.rejects(
      () => decryptIpfsPayload(tampered, enc.rawKeyBytes),
      /authentication tag mismatch/i
    );
  });

  it("wrong key fails to decrypt", async () => {
    const plaintext = new TextEncoder().encode("FAKE-PATIENT-RECORD");
    const enc = await encryptBytesForIpfs(plaintext, {
      name: "record.txt",
      mimeType: "text/plain",
    });

    const wrongKey = globalThis.crypto.getRandomValues(new Uint8Array(32));
    await assert.rejects(
      () => decryptIpfsPayload(enc.envelope, wrongKey),
      /authentication tag mismatch/i
    );
  });

  it("tampered AAD header (IV byte) fails GCM authentication", async () => {
    const plaintext = new TextEncoder().encode("FAKE-AAD-TEST");
    const enc = await encryptBytesForIpfs(plaintext, {
      name: "aad.txt",
      mimeType: "text/plain",
    });

    const tampered = new Uint8Array(enc.envelope);
    tampered[10] ^= 0x01; // Flip a bit inside the 96-bit IV (authenticated via AAD)

    await assert.rejects(
      () => decryptIpfsPayload(tampered, enc.rawKeyBytes),
      /authentication tag mismatch/i
    );
  });

  it("rejects files exceeding MAX_FILE_SIZE_BYTES", async () => {
    const oversized = new Uint8Array(MAX_FILE_SIZE_BYTES + 1);
    await assert.rejects(
      () =>
        encryptBytesForIpfs(oversized, {
          name: "huge.bin",
          mimeType: "application/octet-stream",
        }),
      /exceeds maximum supported size/i
    );
  });
});
