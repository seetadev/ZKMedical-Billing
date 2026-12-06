import { describe, it, beforeEach, afterEach } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildIdentityAccessControlConditions,
  type LitCryptoAdapter,
  type LitClientLike,
} from "./litAccessControl";
import {
  encryptAndUploadToIpfs,
  fetchAndDecryptFromIpfs,
} from "./encryptedIpfs";

function createMockLitAdapter(): {
  adapter: LitCryptoAdapter;
  captured: { encryptData?: string; accs?: unknown; network?: string };
} {
  const captured: { encryptData?: string; accs?: unknown; network?: string } = {};
  const store = new Map<string, string>();

  const adapter: LitCryptoAdapter = {
    createClient: (network): LitClientLike => {
      captured.network = network;
      return {
        connect: async () => undefined,
        disconnect: async () => undefined,
        getLatestBlockhash: async () => "0xmockblockhash",
        getSessionSigs: async () => ({ mock: true }),
      };
    },
    encryptString: async ({ accessControlConditions, dataToEncrypt }) => {
      captured.accs = accessControlConditions;
      captured.encryptData = dataToEncrypt;
      const fakeCiphertext = Buffer.from(`lit-wrapped:${dataToEncrypt}`).toString("base64");
      const hash = "0xmockhash";
      store.set(fakeCiphertext, dataToEncrypt);
      return { ciphertext: fakeCiphertext, dataToEncryptHash: hash };
    },
    decryptToString: async ({ ciphertext }) => {
      const val = store.get(ciphertext);
      if (!val) throw new Error("Unauthorized or unknown ciphertext");
      return val;
    },
  };

  return { adapter, captured };
}

describe("litAccessControl & encryptedIpfs", () => {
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

  it("builds identity-only ACCs for patient and authorized doctor (no balance checks)", () => {
    const patient = "0x1111111111111111111111111111111111111111";
    const doctor = "0x2222222222222222222222222222222222222222";
    const accs = buildIdentityAccessControlConditions([patient, doctor]);

    assert.equal(accs.length, 3);
    assert.deepEqual(accs[1], { operator: "or" });
    const serialized = JSON.stringify(accs);
    assert.equal(serialized.includes("eth_getBalance"), false);
    assert.equal(serialized.includes(":userAddress"), true);
    assert.equal(serialized.includes(patient.toLowerCase()), true);
    assert.equal(serialized.includes(doctor.toLowerCase()), true);
  });

  it("uploads ONLY opaque ciphertext (no plaintext marker or filename) and round-trips via mocked Lit + IPFS", async () => {
    const marker = "FAKE-PATIENT-DIAGNOSIS-MARKER-XYZ-999";
    const originalFile = new File(
      [new TextEncoder().encode(`Prescription: ${marker}`)],
      "patient-prescription-secret.pdf",
      { type: "application/pdf" }
    );

    const { adapter, captured } = createMockLitAdapter();
    let uploadedFile: File | undefined;
    let uploadedBytes: Uint8Array | undefined;

    const ref = await encryptAndUploadToIpfs(
      originalFile,
      [
        "0x1111111111111111111111111111111111111111",
        "0x2222222222222222222222222222222222222222",
      ],
      {
        litAdapter: adapter,
        uploader: async (opaqueFile) => {
          uploadedFile = opaqueFile;
          uploadedBytes = new Uint8Array(await opaqueFile.arrayBuffer());
          return "QmMockEncryptedCid123";
        },
      }
    );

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

    assert.equal(captured.network, "datil-dev");
    assert.equal(JSON.stringify(captured.accs).includes("eth_getBalance"), false);
    assert.equal(ref.cid, "QmMockEncryptedCid123");
    assert.equal(JSON.stringify(ref).includes(captured.encryptData!), false);

    // Fetch & decrypt
    const decrypted = await fetchAndDecryptFromIpfs(
      JSON.stringify(ref),
      {
        getAddress: async () => "0x2222222222222222222222222222222222222222",
        signMessage: async () => "0xmocksignature",
      },
      {
        litAdapter: adapter,
        fetcher: async (cid) => {
          assert.equal(cid, "QmMockEncryptedCid123");
          return uploadedBytes!;
        },
      }
    );

    assert.equal(new TextDecoder().decode(decrypted.bytes), `Prescription: ${marker}`);
    assert.equal(decrypted.metadata.name, "patient-prescription-secret.pdf");
    assert.equal(decrypted.metadata.mimeType, "application/pdf");
  });

  it("blocks encryptAndUploadToIpfs when feature flag is off", async () => {
    process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS = "false";
    const file = new File(["fake"], "fake.txt", { type: "text/plain" });
    await assert.rejects(
      () =>
        encryptAndUploadToIpfs(file, [
          "0x1111111111111111111111111111111111111111",
        ]),
      /disabled until client-side encryption/i
    );
  });

  it("regression: no MedETH/frontend/src file calls lighthouse.upload outside encryptedIpfs.ts or uses Cayenne/eth_getBalance", () => {
    const srcRoot = path.resolve(__dirname, "../..");
    const files: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.includes(".test.")) {
          files.push(full);
        }
      }
    }
    walk(srcRoot);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(srcRoot, file).replace(/\\/g, "/");
      if (rel !== "lib/crypto/encryptedIpfs.ts") {
        assert.equal(
          content.includes("lighthouse.upload"),
          false,
          `Unexpected direct lighthouse.upload in ${rel}`
        );
      }
      assert.equal(
        content.includes("LitNetwork.Cayenne"),
        false,
        `Deprecated LitNetwork.Cayenne found in ${rel}`
      );
      assert.equal(
        content.includes("eth_getBalance"),
        false,
        `Insecure eth_getBalance ACC found in ${rel}`
      );
    }
  });
});
