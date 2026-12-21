import { Type, Static } from "@sinclair/typebox";
import { FormatRegistry } from "@sinclair/typebox/type";

FormatRegistry.Set("date-time", (value) => {
  return !isNaN(Date.parse(value));
});

// Both headers have second precision. Round-trip UTC to reject dates
// that JavaScript would normalize, such as February 30.
FormatRegistry.Set("version-instant", (value) => {
  const date = new Date(value);
  return (
    value.length === 20 &&
    Number.isFinite(date.getTime()) &&
    date.toISOString().replace(".000Z", "Z") === value
  );
});

/**
 * Schema for deprecation information
 */
export const DeprecatedVersionInfoSchema = Type.Object(
  {
    deprecatedAt: Type.String({
      format: "version-instant",
      description: "Effective deprecation date in UTC (YYYY-MM-DDTHH:mm:ssZ)",
    }),
    sunset: Type.Optional(
      Type.String({
        format: "version-instant",
        description: "Planned retirement date in UTC (YYYY-MM-DDTHH:mm:ssZ)",
      }),
    ),
  },
  {
    $id: "DeprecatedVersionInfo",
    additionalProperties: false,
    description: "Deprecation information for a specific API version",
  },
);

/**
 * Schema for API version configuration
 */
export const ApiVersionConfigSchema = Type.Object(
  {
    stable: Type.String({
      pattern: "^\\d+\\.\\d+\\.\\d+$",
      description: "Current stable version (semantic version format)",
    }),
    aliases: Type.Record(Type.String(), Type.String(), {
      description: "Version aliases (e.g., 'v0' -> '0.2.0')",
    }),
    supported: Type.Readonly(
      Type.Array(Type.String(), {
        description: "List of all supported versions",
      }),
    ),
    deprecated: Type.Record(Type.String(), DeprecatedVersionInfoSchema, {
      description: "Deprecated versions and their optional sunset dates",
    }),
    sunsetted: Type.Readonly(
      Type.Array(Type.String(), {
        description: "Versions that are no longer available",
      }),
    ),
  },
  {
    $id: "ApiVersionConfig",
    description: "Complete API version configuration",
  },
);

/**
 * Type exports for use throughout the codebase
 */
export type DeprecatedVersionInfo = Static<typeof DeprecatedVersionInfoSchema>;
export type ApiVersionConfigType = Static<typeof ApiVersionConfigSchema>;
