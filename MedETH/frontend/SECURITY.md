# Security & Client-Side Encryption Model (`MedETH/frontend`)

## 1. Encryption Model (Client-Side Before IPFS Upload)

All sensitive medical files (medical records, prescriptions, doctor degree certificates, profile images) are encrypted **in the browser** before any bytes leave the client:

- **Cipher:** `AES-256-GCM` via the browser WebCrypto API (`src/lib/crypto/fileEncryption.ts`).
- **Key & IV:** A fresh random 256-bit AES key and fresh random 96-bit IV are generated per file (`crypto.getRandomValues`). An IV is never reused with the same key.
- **Envelope Format (`MCENC` v1):**
  - `5 bytes`: Magic `"MCENC"`
  - `1 byte`: Version (`0x01`)
  - `1 byte`: Algorithm (`0x01` = AES-256-GCM)
  - `1 byte`: IV length (`12`)
  - `12 bytes`: Random 96-bit IV
  - `N bytes`: AES-256-GCM ciphertext + 128-bit authentication tag
- **Confidential Metadata:** Original filename, MIME type, size, and timestamp are length-prefixed inside the encrypted plaintext payload. IPFS/Lighthouse uploads receive only an opaque `"encrypted-record.bin"` (`application/octet-stream`) blob.
- **Fail-Closed Decryption:** `decryptIpfsPayload()` verifies the magic header, version, algorithm, IV length, and GCM authentication tag, failing closed on any tampering or wrong key. Decrypted files are rendered via browser-local `URL.createObjectURL()` and revoked on modal close/unmount.

## 2. Key Management & Lit Protocol Access Control

- **Networks:** Uses `@lit-protocol/lit-node-client` v7+ with `@lit-protocol/encryption`.
  - Development: `datil-dev` (`NEXT_PUBLIC_LIT_NETWORK=datil-dev`)
  - Production: `datil` (`NEXT_PUBLIC_LIT_NETWORK=datil`)
- **Identity-Only Access Control Conditions (ACCs):** `buildIdentityAccessControlConditions()` restricts key unwrapping to explicit `:userAddress` wallet matches (the patient wallet and/or explicitly authorized doctor wallets). Balance-check ACCs (`eth_getBalance`) have been removed.
  - *Note:* `DoctorSide.sol` does not expose a single-call `isVerifiedDoctor(address)` view function, so explicit wallet address lists are used until `DoctorSide.sol` is updated.
- **No Plaintext Key Storage:** Per-file AES keys are wrapped via Lit (`wrapFileKeyWithLit`), zeroed in memory (`zeroKey()`), and never logged, stored in `localStorage`, or written to IPFS/on-chain.

## 3. Revocation & Known Limitations

- **Future Files Only:** Removing a doctor's wallet from the authorized address list prevents that doctor from unwrapping keys for **future** uploads.
- **Already-Shared Files:** Any doctor who previously unwrapped a key or downloaded/decrypted a file already possesses the plaintext; immutable IPFS data and previously obtained plaintext cannot be recalled.
- **On-Chain Metadata (`F-01`):** `UserSide.sol` and `DoctorSide.sol` still store `userName`, `userEmail`, `reportName`, and appointment fields in public contract state. Aadhaar document upload has been removed from the UI (passing `""` to preserve ABI compatibility), but `F-01` requires separate contract changes.
- **DMP Pinata Apps:** `DMP'25/Govt-Invoice-Starknet` and `DMP'26/*` Pinata uploaders remain blocked behind `VITE_ENABLE_SENSITIVE_UPLOADS=false` as a follow-up item.

## 4. Maintainer Remediation: Auditing & Unpinning Exposed CIDs

> **Warning:** IPFS/Filecoin content is public and may be cached or pinned by third-party nodes/gateways. **Treat all previously uploaded Aadhaar cards, medical records, and invoices as permanently exposed.**

1. **Audit on-chain & database CIDs:** Query `DoctorSide.ReportIdtoPatintReport`, `UserSide.userIdtoUser`, and `MedInvoiceContract.FileSaved` events for all historical CIDs.
2. **Unpin from Lighthouse:** Log in to the Lighthouse dashboard (or call the Lighthouse API) and delete/unpin all legacy plaintext CIDs.
3. **Unpin from Pinata:** List pins via `GET https://api.pinata.cloud/data/pinList?status=pinned` and remove legacy pins via `DELETE https://api.pinata.cloud/pinning/unpin/<CID>`.
4. **Rotate credentials & notify affected users** per applicable breach-notification policies.
