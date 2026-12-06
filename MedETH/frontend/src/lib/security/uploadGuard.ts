export const SENSITIVE_UPLOAD_DISABLED_MESSAGE =
  "Sensitive document uploads to IPFS are disabled until client-side encryption is enabled.";

export function isSensitiveUploadsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS === "true";
}

export function assertSensitiveUploadsEnabled(): void {
  if (!isSensitiveUploadsEnabled()) {
    throw new Error(SENSITIVE_UPLOAD_DISABLED_MESSAGE);
  }
}
