# Security & Client-Side Encryption Model (`MedETH/frontend`)

## 1. Immediate Containment (Default-Off Feature Flag)

Sensitive document uploads to IPFS are **disabled by default**:
- `MedETH/frontend`: `NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS` defaults to `"false"` (`src/lib/security/uploadGuard.ts`).
- `DMP'25/Govt-Invoice-Starknet` and `DMP'26/*`: `VITE_ENABLE_SENSITIVE_UPLOADS` defaults to `"false"`.

> **Note:** A client-side feature flag is containment only. Do not enable it until a production `KeyWrapper` is implemented and deployed.

## 2. Client-Side Encryption (`AES-256-GCM`)

Sensitive files (medical records, prescriptions, doctor degree certificates) are encrypted **in the browser** before upload (`src/lib/crypto/fileEncryption.ts`):

- **Cipher:** `AES-256-GCM` via WebCrypto (`crypto.subtle`), 128-bit authentication tag.
- **Per-File Key & IV:** Fresh random 256-bit AES key and fresh random 96-bit IV (`crypto.getRandomValues`) per encryption.
- **Envelope Format (`MCENC` v1, 20-byte authenticated header):**
  - `5 bytes`: Magic `"MCENC"`
  - `1 byte`: Version (`0x01`)
  - `1 byte`: Algorithm (`0x01` = AES-256-GCM)
  - `1 byte`: IV length (`12`)
  - `12 bytes`: Random 96-bit IV
  - `N bytes`: AES-256-GCM ciphertext + 128-bit tag (with the 20-byte header passed as GCM `additionalData` / AAD)
- **Confidential Metadata & Size Cap:** Original filename, MIME type, size, and timestamp are stored inside the encrypted payload; IPFS receives only an opaque `"encrypted-record.bin"` (`application/octet-stream`) blob. Files are capped at `25 MiB` (`MAX_FILE_SIZE_BYTES`) to bound browser memory.
- **Fail-Closed Decryption:** `decryptIpfsPayload()` verifies the header and GCM tag (including AAD), failing closed on any tampering or wrong key. Decrypted files render via browser-local `URL.createObjectURL()` and are revoked after use.
- **Public Avatars:** Non-PHI doctor display avatars use `src/lib/ipfs/publicAvatar.ts` (enforcing `image/*` and `<= 5 MiB`) so public directory `<Avatar>` components render without decryption.

## 3. Key Management (`KeyWrapper` Interface — Follow-Up)

- Lit Protocol has been removed completely (its Datil/Naga networks are shut down).
- `src/lib/crypto/keyWrapper.ts` defines the `KeyWrapper` interface (`wrapKey`, `unwrapKey`) and defaults to `NotConfiguredKeyWrapper`, which **fails closed** until a key-management implementation is added in a follow-up PR.

## 4. Data Minimization (Aadhaar Removal)

- Aadhaar card upload UI has been removed from patient and doctor registration (`src/pages/user-registration/index.tsx`, `src/components/DoctorRegistrationForm/Form.tsx`).
- `""` is passed for `_userAadhar` in `createUser(...)` to preserve `UserSide.sol` ABI compatibility without modifying contracts.

## 5. Maintainer Remediation & Follow-Ups

> **Warning:** IPFS/Filecoin content is public and effectively permanent. **Treat all previously uploaded Aadhaar cards, medical records, and invoices as exposed.**

Follow-up issues (out of scope for this PR):
1. **Key Management:** Implement `KeyWrapper` (e.g., recipient key wrapping or authenticated KMS).
2. **Access Control / Authorized Decryption:** Enforce role-based / patient-authorized decryption on-chain & off-chain.
3. **Aadhaar VC Verification:** Replace raw Aadhaar collection with verifiable credentials / salted commitments.
4. **Remediation of Already-Uploaded CIDs:** Audit historical CIDs from `DoctorSide` / `UserSide` / `MedInvoiceContract` events and unpin legacy plaintext CIDs from Lighthouse and Pinata.
