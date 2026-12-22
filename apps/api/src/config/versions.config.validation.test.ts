import { describe, it } from "node:test";
import assert from "node:assert";
import { Value } from "@sinclair/typebox/value";
import {
  API_VERSION_CONFIG,
  ApiVersionConfigSchema,
  validateApiVersionConfig,
} from "./api-version.config.js";

describe("API Version Configuration Validation", () => {
  describe("TypeBox Schema Validation", () => {
    it("should validate the current configuration", () => {
      const isValid = Value.Check(ApiVersionConfigSchema, API_VERSION_CONFIG);
      assert.ok(
        isValid,
        "Current configuration should be valid according to schema",
      );
    });

    it("should reject invalid semantic version format", () => {
      const invalidConfig = {
        ...API_VERSION_CONFIG,
        stable: "v1.0", // Invalid format (needs X.Y.Z)
      };

      const isValid = Value.Check(ApiVersionConfigSchema, invalidConfig);
      assert.strictEqual(
        isValid,
        false,
        "Should reject invalid semantic version",
      );
    });
  });

  describe("deprecation dates at startup", () => {
    const deprecatedAt = "2024-02-29T12:00:00Z";

    it("requires a deprecation date even when a sunset is set", () => {
      assert.throws(
        () => validateDates({ sunset: deprecatedAt }),
        /deprecatedAt/,
      );
    });

    for (const invalid of [
      "not-a-date",
      "2024-02-30T12:00:00Z",
      "2024-02-29",
      "2024-02-29T12:00:00.500Z",
    ]) {
      it(`rejects ${invalid} in either date`, () => {
        assert.throws(
          () => validateDates({ deprecatedAt: invalid }),
          /deprecatedAt/,
        );
        assert.throws(
          () => validateDates({ deprecatedAt, sunset: invalid }),
          /sunset/,
        );
      });
    }

    it("allows deprecation before a sunset is announced", () => {
      assert.doesNotThrow(() => validateDates({ deprecatedAt }));
    });

    it("allows identical dates under RFC 9745 section 4", () => {
      assert.doesNotThrow(() =>
        validateDates({ deprecatedAt, sunset: deprecatedAt }),
      );
    });

    it("rejects a sunset one second before deprecation", () => {
      assert.throws(
        () => validateDates({ deprecatedAt, sunset: "2024-02-29T11:59:59Z" }),
        /0\.1\.0 sunset cannot precede deprecatedAt/,
      );
    });
  });
});

function validateDates(info: unknown) {
  return validateApiVersionConfig({
    ...API_VERSION_CONFIG,
    deprecated: { "0.1.0": info },
  });
}
