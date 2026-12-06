import { LIT_NETWORK, LIT_ABILITY } from "@lit-protocol/constants";

export type LitNetworkName = "datil-dev" | "datil";

export interface IdentityAccessControlCondition {
  contractAddress: string;
  standardContractType: string;
  chain: string;
  method: string;
  parameters: string[];
  returnValueTest: {
    comparator: string;
    value: string;
  };
}

export interface AccessControlBooleanOperator {
  operator: "or";
}

export type AccessControlConditions = Array<
  IdentityAccessControlCondition | AccessControlBooleanOperator
>;

export interface WrappedKeyEnvelope {
  ciphertext: string;
  dataToEncryptHash: string;
  accessControlConditions: AccessControlConditions;
  chain: string;
  litNetwork: LitNetworkName;
}

export interface LitClientLike {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  getLatestBlockhash: () => Promise<string>;
  getSessionSigs: (params: Record<string, unknown>) => Promise<unknown>;
}

export interface LitCryptoAdapter {
  createClient: (network: LitNetworkName) => LitClientLike;
  encryptString: (
    params: { accessControlConditions: unknown; dataToEncrypt: string },
    client: LitClientLike
  ) => Promise<{ ciphertext: string; dataToEncryptHash: string }>;
  decryptToString: (
    params: {
      accessControlConditions: unknown;
      ciphertext: string;
      dataToEncryptHash: string;
      sessionSigs: unknown;
      chain: string;
    },
    client: LitClientLike
  ) => Promise<string>;
}

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export function getLitNetwork(): LitNetworkName {
  const configured = process.env.NEXT_PUBLIC_LIT_NETWORK;
  if (configured === "datil") {
    return LIT_NETWORK.Datil as LitNetworkName;
  }
  return LIT_NETWORK.DatilDev as LitNetworkName;
}

/**
 * Builds identity-only Lit access control conditions:
 * `:userAddress` must match one of the explicitly authorized EVM addresses
 * (patient wallet and/or verified doctor wallets). No balance checks are used.
 */
export function buildIdentityAccessControlConditions(
  authorizedAddresses: string[],
  chain = "sepolia"
): AccessControlConditions {
  const normalized = Array.from(
    new Set(
      authorizedAddresses
        .map((addr) => addr.trim())
        .filter((addr) => EVM_ADDRESS_RE.test(addr))
        .map((addr) => addr.toLowerCase())
    )
  );

  if (normalized.length === 0) {
    throw new Error(
      "At least one valid non-empty EVM wallet address is required for access control."
    );
  }

  const conditions: AccessControlConditions = [];
  normalized.forEach((addr, index) => {
    if (index > 0) {
      conditions.push({ operator: "or" });
    }
    conditions.push({
      contractAddress: "",
      standardContractType: "",
      chain,
      method: "",
      parameters: [":userAddress"],
      returnValueTest: {
        comparator: "=",
        value: addr,
      },
    });
  });

  return conditions;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function getDefaultLitAdapter(): Promise<LitCryptoAdapter> {
  const [{ LitNodeClient }, { encryptString, decryptToString }] =
    await Promise.all([
      import("@lit-protocol/lit-node-client"),
      import("@lit-protocol/encryption"),
    ]);
  return {
    createClient: (litNetwork: LitNetworkName) =>
      new LitNodeClient({ litNetwork, debug: false }) as unknown as LitClientLike,
    encryptString: (params, client) =>
      encryptString(params as never, client as never),
    decryptToString: (params, client) =>
      decryptToString(params as never, client as never),
  };
}

/**
 * Wraps the per-file AES-256-GCM key using Lit Protocol identity ACCs.
 * Never logs or persists the plaintext key.
 */
export async function wrapFileKeyWithLit(
  rawKeyBytes: Uint8Array,
  authorizedAddresses: string[],
  options?: { chain?: string; litNetwork?: LitNetworkName; adapter?: LitCryptoAdapter }
): Promise<WrappedKeyEnvelope> {
  if (rawKeyBytes.byteLength !== 32) {
    throw new Error("Expected a 256-bit (32-byte) AES key to wrap.");
  }
  const chain = options?.chain ?? "sepolia";
  const litNetwork = options?.litNetwork ?? getLitNetwork();
  const adapter = options?.adapter ?? (await getDefaultLitAdapter());
  const accessControlConditions = buildIdentityAccessControlConditions(
    authorizedAddresses,
    chain
  );

  const client = adapter.createClient(litNetwork);
  await client.connect();
  let keyBase64 = bytesToBase64(rawKeyBytes);
  try {
    const { ciphertext, dataToEncryptHash } = await adapter.encryptString(
      {
        accessControlConditions,
        dataToEncrypt: keyBase64,
      },
      client
    );
    return {
      ciphertext,
      dataToEncryptHash,
      accessControlConditions,
      chain,
      litNetwork,
    };
  } finally {
    keyBase64 = "";
    await client.disconnect().catch(() => undefined);
  }
}

export interface WalletSignerLike {
  getAddress: () => Promise<string>;
  signMessage: (message: string | Uint8Array) => Promise<string>;
}

/**
 * Unwraps the per-file AES-256-GCM key using Lit session signatures for the connected wallet.
 */
export async function unwrapFileKeyWithLit(
  wrapped: WrappedKeyEnvelope,
  signer: WalletSignerLike,
  options?: { adapter?: LitCryptoAdapter }
): Promise<Uint8Array> {
  const adapter = options?.adapter ?? (await getDefaultLitAdapter());
  const client = adapter.createClient(wrapped.litNetwork || getLitNetwork());
  await client.connect();

  try {
    const {
      LitAccessControlConditionResource,
      createSiweMessageWithRecaps,
      generateAuthSig,
    } = await import("@lit-protocol/auth-helpers");
    const accsResourceString =
      await LitAccessControlConditionResource.generateResourceString(
        wrapped.accessControlConditions as never,
        wrapped.dataToEncryptHash
      );

    const walletAddress = await signer.getAddress();
    const sessionSigs = await client.getSessionSigs({
      chain: wrapped.chain || "sepolia",
      expiration: new Date(Date.now() + 1000 * 60 * 60).toISOString(),
      resourceAbilityRequests: [
        {
          resource: new LitAccessControlConditionResource(accsResourceString),
          ability: LIT_ABILITY.AccessControlConditionDecryption,
        },
      ],
      authNeededCallback: async ({
        resourceAbilityRequests,
        expiration,
        uri,
      }: {
        resourceAbilityRequests?: unknown;
        expiration?: string;
        uri?: string;
      }) => {
        const toSign = await createSiweMessageWithRecaps({
          uri: uri || "http://localhost",
          expiration:
            expiration || new Date(Date.now() + 1000 * 60 * 60).toISOString(),
          resources: (resourceAbilityRequests as never) || [],
          walletAddress,
          nonce: await client.getLatestBlockhash(),
          litNodeClient: client as never,
        });

        return await generateAuthSig({
          signer: signer as never,
          toSign,
        });
      },
    });

    const keyBase64 = await adapter.decryptToString(
      {
        accessControlConditions: wrapped.accessControlConditions,
        ciphertext: wrapped.ciphertext,
        dataToEncryptHash: wrapped.dataToEncryptHash,
        sessionSigs,
        chain: wrapped.chain || "sepolia",
      },
      client
    );

    const rawKeyBytes = base64ToBytes(keyBase64);
    if (rawKeyBytes.byteLength !== 32) {
      throw new Error("Unwrapped key has invalid length.");
    }
    return rawKeyBytes;
  } finally {
    await client.disconnect().catch(() => undefined);
  }
}
