import lighthouse from "@lighthouse-web3/sdk";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MiB

/**
 * Uploads a non-PHI public doctor display avatar image so patients/visitors
 * can render <Avatar src="https://gateway.lighthouse.storage/ipfs/<cid>" />.
 * Rejects non-image files (e.g. PDFs/documents) so sensitive records cannot
 * accidentally use this path.
 */
export async function uploadPublicAvatar(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Public display avatar must be an image file.");
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error("Public display avatar must be 5 MiB or smaller.");
  }
  const apiKey = process.env.NEXT_PUBLIC_LIGHTHOUSE_API_KEY;
  if (!apiKey) {
    throw new Error("Lighthouse API key is not configured.");
  }
  const opaqueImage = new File([file], "avatar-image", { type: file.type });
  const output = await lighthouse.upload([opaqueImage], apiKey, false, undefined);
  const hash = output?.data?.Hash;
  if (!hash) {
    throw new Error("Lighthouse avatar upload failed to return a CID.");
  }
  return hash;
}
