import { FastifyInstance, FastifyPluginOptions } from "fastify";
import { gte } from "semver";
import { resolveVersion } from "../config/versions.config.js";

interface VersionedRouteOptions extends FastifyPluginOptions {
  /**
   * Base path for the route (e.g., "/quotes", "/health")
   */
  basePath: string;

  /**
   * Minimum API version required for this route (e.g. "0.2.0")
   * If set, versions lower than this will not be registered
   */
  minVersion?: string;

  /**
   * Route registration function
   * Receives the full version even when the URL uses an alias.
   */
  routePlugin: (
    fastify: FastifyInstance,
    opts: FastifyPluginOptions & { version: string; hideFromSwagger: boolean },
  ) => Promise<void>;

  /**
   * Optional version-specific options to pass to the route plugin
   * Keyed by the resolved version (e.g., "0.1.0").
   */
  versionOptions?: Record<string, FastifyPluginOptions>;
}

/**
 * Helper plugin to register versioned routes
 * Automatically registers:
 * - Canonical route (stable version) - documented in Swagger
 * - All alias routes - hidden from Swagger
 * - Default route (no version prefix) - hidden from Swagger
 */
export async function registerVersionedRoutes(
  fastify: FastifyInstance,
  opts: VersionedRouteOptions,
) {
  const { basePath, routePlugin, versionOptions = {}, minVersion } = opts;

  const versionPrefixes = fastify.getVersionPrefixes();
  const canonicalPrefix = `v${fastify.versionConfig.stable}`;

  for (const versionPrefix of versionPrefixes) {
    const isCanonical = versionPrefix === canonicalPrefix;

    const version = resolveVersion(versionPrefix, fastify.versionConfig);

    if (minVersion && !gte(version, minVersion)) {
      continue;
    }

    // Build full prefix
    const fullPrefix = versionPrefix
      ? `/${versionPrefix}${basePath}`
      : basePath;

    await fastify.register(routePlugin, {
      ...versionOptions[version],
      prefix: fullPrefix,
      hideFromSwagger: !isCanonical,
      version,
    });

    fastify.log.info(
      `Registered ${basePath} at: ${fullPrefix} ${isCanonical ? "(documented in Swagger)" : "(hidden from Swagger)"}`,
    );
  }
}
