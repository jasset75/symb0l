import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import {
  healthRoutes,
  type HealthV1Type,
  type HealthV2Type,
} from "./modules/health/index.js";
import versionHeadersPlugin from "./plugins/version-headers.plugin.js";
import versionResolverPlugin from "./plugins/version-resolver.plugin.js";
import { registerVersionedRoutes } from "./plugins/versioned-routes.plugin.js";

// Keep the presence and type of fields that vary between requests.
function healthContract(body: HealthV1Type | HealthV2Type) {
  const { timestamp, ...contract } = body;
  assert.equal(typeof timestamp, "string");
  assert.ok(Number.isFinite(Date.parse(timestamp)));
  if ("uptime" in contract) {
    assert.ok(Number.isFinite(contract.uptime) && contract.uptime >= 0);
    contract.uptime = 0;
  }
  return contract;
}

describe("Versioned routes", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    await app.register(versionResolverPlugin);
    await app.register(versionHeadersPlugin);
  });

  afterEach(async () => {
    await app.close();
  });

  for (const [alias, version] of [
    ["/v0.1/health", "0.1.0"],
    ["/v0.2/health", "0.2.0"],
    ["/v0/health", "0.2.0"],
    ["/health", "0.2.0"],
  ]) {
    const canonical = `/v${version}/health`;
    it(`${alias} serves the same contract as ${canonical}`, async () => {
      await app.register(registerVersionedRoutes, {
        basePath: "/health",
        routePlugin: healthRoutes,
      });

      const expected = await app.inject({ url: canonical });
      const actual = await app.inject({ url: alias });
      assert.equal(expected.statusCode, 200);
      assert.equal(actual.statusCode, expected.statusCode);
      assert.equal(expected.headers["x-resolved-version"], version);
      for (const header of [
        "content-type",
        "x-resolved-version",
        "x-api-stable-version",
        "deprecation",
        "sunset",
        "link",
      ]) {
        assert.equal(actual.headers[header], expected.headers[header], header);
      }
      assert.deepEqual(
        healthContract(actual.json()),
        healthContract(expected.json()),
      );
    });
  }

  it("uses the resolved version for route options and minimum version checks", async () => {
    await app.register(registerVersionedRoutes, {
      basePath: "/example",
      minVersion: "0.2.0",
      versionOptions: { "0.2.0": { label: "current" } },
      routePlugin: async (server, opts) => {
        server.get("/", async () => ({
          version: opts.version,
          label: opts.label,
          hidden: opts.hideFromSwagger,
        }));
      },
    });

    for (const prefix of ["/v0.2.0", "/v0.2", "/v0", ""]) {
      const res = await app.inject({ url: `${prefix}/example` });
      assert.deepEqual(res.json(), {
        version: "0.2.0",
        label: "current",
        hidden: prefix !== "/v0.2.0",
      });
    }
    for (const prefix of ["/v0.1.0", "/v0.1"]) {
      const res = await app.inject({ url: `${prefix}/example` });
      assert.equal(res.statusCode, 404);
    }
  });
});
