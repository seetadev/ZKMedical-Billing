export interface WrappedKeyEnvelope {
  scheme: string;
  ciphertext: string;
  authorizedAddresses: string[];
}

export interface KeyWrapper {
  wrapKey(
    rawKeyBytes: Uint8Array,
    authorizedAddresses: string[]
  ): Promise<WrappedKeyEnvelope>;
  unwrapKey(
    wrappedKey: WrappedKeyEnvelope,
    requesterAddress?: string
  ): Promise<Uint8Array>;
}

export const KEY_MANAGEMENT_NOT_CONFIGURED_MESSAGE =
  "Key management is not configured yet. Configure a KeyWrapper implementation before enabling sensitive uploads or decrypting records.";

/**
 * Default fail-closed KeyWrapper stub. Key management and access control
 * are intentionally deferred to a separate follow-up PR.
 */
export const NotConfiguredKeyWrapper: KeyWrapper = {
  async wrapKey(): Promise<WrappedKeyEnvelope> {
    throw new Error(KEY_MANAGEMENT_NOT_CONFIGURED_MESSAGE);
  },
  async unwrapKey(): Promise<Uint8Array> {
    throw new Error(KEY_MANAGEMENT_NOT_CONFIGURED_MESSAGE);
  },
};
