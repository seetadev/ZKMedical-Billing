import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isSensitiveUploadsEnabled,
  assertSensitiveUploadsEnabled,
} from "./uploadGuard.ts";

describe("uploadGuard (Step 2 containment)", () => {
  it("blocks sensitive uploads by default when env var is unset or false", () => {
    delete process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS;
    assert.equal(isSensitiveUploadsEnabled(), false);
    assert.throws(() => assertSensitiveUploadsEnabled(), /disabled until client-side encryption/i);

    process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS = "false";
    assert.equal(isSensitiveUploadsEnabled(), false);
    assert.throws(() => assertSensitiveUploadsEnabled(), /disabled until client-side encryption/i);
  });

  it("allows uploads only when NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS === 'true'", () => {
    process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS = "true";
    assert.equal(isSensitiveUploadsEnabled(), true);
    assert.doesNotThrow(() => assertSensitiveUploadsEnabled());
    delete process.env.NEXT_PUBLIC_ENABLE_SENSITIVE_UPLOADS;
  });
});
