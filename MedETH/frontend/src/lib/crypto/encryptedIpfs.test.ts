import { describe, it, beforeEach, afterEach } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  KEY_MANAGEMENT_NOT_CONFIGURED_MESSAGE,
  type KeyWrapper,
  type WrappedKeyEnvelope,
} from "./keyWrapper";
import {
  encryptAndUploadToIpfs,
  fetchAndDecryptFromIpfs,
  isEncryptedIpfsReference,
} from "./encryptedIpfs";

function createMockKeyWrapper(): {
  wrapper: KeyWrapper;
  captured: { wrapped?: WrappedKeyEnvelope; rawKeyHex?: string };
} {
  const captured: { wrapped?: WrappedKeyEnvelope; rawKeyHex?: string } = {};
  const keyStore = new Map<string, Uint8Array>();

  const wrapper: KeyWrapper = {
    async wrapKey(rawKeyBytes, authorizedAddresses) {
      const hex = Buffer.from(rawKeyBytes).toString("hex");
      captured.rawKeyHex = hex;
      const fakeCiphertext = Buffer.from(`wrapped:${hex}`).toString("base64");
      keyStore.set(fakeCiphertext, new Uint8Array(rawKeyBytes));
      const envelope: WrappedKeyEnvelope = {
        scheme: "mock-test-wrapper",
        ciphertext: fakeCiphertext,
        authorizedAddresses,
      };
      captured.wrapped = envelope;
      return envelope;
    },
    async unwrapKey(wrappedKey, requesterAddress) {
      if (
        requesterAddress &&
        !wrappedKey.authorizedAddresses
          .map((a) => a.toLowerCase())
          .includes(requesterAddress.toLowerCase())
      ) {
        throw new Error("Unauthorized requester");
      }
      const key = keyStore.get(wrappedKey.ciphertext);
      if (!key) throw new Error("Unknown wrapped key");
      return new Uint8Array(key);
    },
  };

  return { wrapper, captured };
}

describe("keyWrapper & encryptedIpfs", () => {
  const prevFlag = process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS = "true";
  });

  afterEach(() => {
    if (prevFlag === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS;
    } else {
      process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS = prevFlag;
    }
  });

  it("fails closed when default NotConfiguredKeyWrapper is used", async () => {
    const file = new File(["fake-data"], "fake.pdf", { type: "application/pdf" });
    await assert.rejects(
      () =>
        encryptAndUploadToIpfs(file, ["0x1111111111111111111111111111111111111111"], {
          uploader: async () => "QmShouldNotBeCalled",
        }),
      new RegExp(KEY_MANAGEMENT_NOT_CONFIGURED_MESSAGE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    );
  });

  it("uploads ONLY opaque ciphertext and round-trips via injected KeyWrapper", async () => {
    const marker = "FAKE-PATIENT-DIAGNOSIS-MARKER-XYZ-999";
    const originalFile = new File(
      [new TextEncoder().encode(`Prescription: ${marker}`)],
      "patient-prescription-secret.pdf",
      { type: "application/pdf" }
    );

    const { wrapper, captured } = createMockKeyWrapper();
    let uploadedFile: File | undefined;
    let uploadedBytes: Uint8Array | undefined;

    const patient = "0x1111111111111111111111111111111111111111";
    const doctor = "0x2222222222222222222222222222222222222222";
    const stranger = "0x3333333333333333333333333333333333333333";

    const ref = await encryptAndUploadToIpfs(originalFile, [patient, doctor], {
      keyWrapper: wrapper,
      uploader: async (opaqueFile) => {
        uploadedFile = opaqueFile;
        uploadedBytes = new Uint8Array(await opaqueFile.arrayBuffer());
        return "QmMockEncryptedCid123";
      },
    });

    if (!uploadedFile || !uploadedBytes) {
      throw new Error("Uploader was not called");
    }
    const capturedFile: File = uploadedFile;
    assert.notEqual(capturedFile, originalFile);
    assert.equal(capturedFile.name, "encrypted-record.bin");
    assert.equal(capturedFile.type, "application/octet-stream");

    const uploadedText = new TextDecoder("latin1").decode(uploadedBytes);
    assert.equal(uploadedText.includes(marker), false);
    assert.equal(uploadedText.includes("patient-prescription-secret.pdf"), false);
    assert.equal(ref.cid, "QmMockEncryptedCid123");
    assert.equal(isEncryptedIpfsReference(JSON.stringify(ref)), true);
    assert.equal(isEncryptedIpfsReference("QmPlainLegacyCid"), false);
    assert.equal(JSON.stringify(ref).includes(captured.rawKeyHex!), false);

    // Authorized doctor decrypts
    const decrypted = await fetchAndDecryptFromIpfs(JSON.stringify(ref), doctor, {
      keyWrapper: wrapper,
      fetcher: async (cid) => {
        assert.equal(cid, "QmMockEncryptedCid123");
        return uploadedBytes!;
      },
    });
    assert.equal(new TextDecoder().decode(decrypted.bytes), `Prescription: ${marker}`);
    assert.equal(decrypted.metadata.name, "patient-prescription-secret.pdf");

    // Unauthorized wallet rejected
    await assert.rejects(
      () =>
        fetchAndDecryptFromIpfs(JSON.stringify(ref), stranger, {
          keyWrapper: wrapper,
          fetcher: async () => uploadedBytes!,
        }),
      /Unauthorized requester/i
    );
  });

  it("blocks encryptAndUploadToIpfs when feature flag is off", async () => {
    process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS = "false";
    const file = new File(["fake"], "fake.txt", { type: "text/plain" });
    await assert.rejects(
      () =>
        encryptAndUploadToIpfs(file, ["0x1111111111111111111111111111111111111111"]),
      /disabled until client-side encryption/i
    );
  });

  it("regression: no unguarded/unencrypted IPFS uploads or Lit Protocol code anywhere in the repo", () => {
    const repoRoot = path.resolve(__dirname, "../../../../..");
    const srcRoot = path.resolve(__dirname, "../..");

    function walk(dir: string, out: string[] = []): string[] {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".git" ||
          entry.name === ".yarn" ||
          entry.name === "audit" ||
          entry.name === "review"
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.includes(".test.")) {
          out.push(full);
        }
      }
      return out;
    }

    for (const file of walk(srcRoot)) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(srcRoot, file).replace(/\\/g, "/");
      if (rel !== "lib/crypto/encryptedIpfs.ts" && rel !== "lib/ipfs/publicAvatar.ts") {
        assert.equal(
          content.includes("lighthouse.upload"),
          false,
          `Unexpected direct lighthouse.upload in MedETH/frontend/src/${rel}`
        );
      }
      assert.equal(
        content.includes("@lit-protocol/"),
        false,
        `Removed Lit Protocol import found in MedETH/frontend/src/${rel}`
      );
      assert.equal(
        content.includes("eth_getBalance"),
        false,
        `Insecure eth_getBalance ACC found in MedETH/frontend/src/${rel}`
      );
    }

    // Repo-wide check: every Pinata upload endpoint must be guarded by VITE_ENABLE_SENSITIVE_UPLOADS
    for (const file of walk(repoRoot)) {
      const relRepo = path.relative(repoRoot, file).replace(/\\/g, "/");
      if (relRepo.includes("scripts/app-screenshot-automation/")) continue;
      const content = fs.readFileSync(file, "utf8");
      if (
        content.includes("pinFileToIPFS") ||
        content.includes("pinJSONToIPFS")
      ) {
        assert.equal(
          content.includes("VITE_ENABLE_SENSITIVE_UPLOADS"),
          true,
          `Unguarded Pinata upload found in ${relRepo}`
        );
      }
    }
  });
});
