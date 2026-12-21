import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import Fastify, { FastifyInstance } from "fastify";
import { healthRoutes } from "../modules/health/index.js";
import versionResolverPlugin from "./version-resolver.plugin.js";
import versionHeadersPlugin from "./version-headers.plugin.js";
import { registerVersionedRoutes } from "./versioned-routes.plugin.js";

describe("API version lifecycle headers", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify({ logger: false });
    await app.register(versionResolverPlugin);
    await app.register(versionHeadersPlugin);
    await app.register(registerVersionedRoutes, {
      basePath: "/health",
      routePlugin: healthRoutes,
    });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  for (const url of ["/v0.1.0/health", "/v0.1/health"]) {
    it(`GET ${url} sends RFC 9745 and RFC 8594 dates and a successor`, async () => {
      const { statusCode, headers } = await app.inject({ url });
      assert.equal(statusCode, 200);
      assert.equal(headers["x-resolved-version"], "0.1.0");
      assert.equal(headers["x-api-stable-version"], "0.2.0");
      assert.equal(headers.deprecation, "@1770508800");
      assert.equal(headers.sunset, "Mon, 08 Feb 2027 00:00:00 GMT");
      assert.equal(headers.link, '</v0.2.0/health>; rel="successor-version"');
    });
  }

  it("keeps the existing v0.1.0 health response body", async () => {
    const res = await app.inject({ url: "/v0.1.0/health" });
    assert.deepEqual(res.json().deprecatedVersions, {
      "0.1.0": { sunset: "2027-02-08T00:00:00Z" },
    });
  });

  it("omits lifecycle headers for the stable version", async () => {
    const { statusCode, headers } = await app.inject({ url: "/health" });
    assert.equal(statusCode, 200);
    assert.equal(headers["x-resolved-version"], "0.2.0");
    assert.equal(headers.deprecation, undefined);
    assert.equal(headers.sunset, undefined);
    assert.equal(headers.link, undefined);
  });

  it("advertises deprecation and the successor before sunset is scheduled", async () => {
    app.versionConfig.apiVersions = {
      ...app.versionConfig.apiVersions,
      deprecated: { "0.1.0": { deprecatedAt: "2023-06-30T23:59:59Z" } },
    };
    const { statusCode, headers } = await app.inject({ url: "/v0.1.0/health" });
    assert.equal(statusCode, 200);
    assert.equal(headers.deprecation, "@1688169599");
    assert.equal(headers.sunset, undefined);
    assert.equal(headers.link, '</v0.2.0/health>; rel="successor-version"');
  });

  it("keeps serving an endpoint past its announced sunset until explicitly retired", async () => {
    app.versionConfig.apiVersions = {
      ...app.versionConfig.apiVersions,
      deprecated: {
        "0.1.0": {
          deprecatedAt: "2023-06-30T23:59:59Z",
          sunset: "2024-06-30T23:59:59Z",
        },
      },
    };
    const { statusCode, headers } = await app.inject({ url: "/v0.1.0/health" });
    assert.equal(statusCode, 200);
    assert.equal(headers.deprecation, "@1688169599");
    assert.equal(headers.sunset, "Sun, 30 Jun 2024 23:59:59 GMT");
  });

  it("returns 410 with migration guidance for an explicitly retired version", async () => {
    app.versionConfig.apiVersions = {
      ...app.versionConfig.apiVersions,
      supported: ["0.2.0"],
      deprecated: {},
      sunsetted: ["0.1.0"],
    };
    const res = await app.inject({ url: "/v0.1.0/health" });
    assert.equal(res.statusCode, 410);
    assert.equal(res.json().stableVersion, "0.2.0");
    assert.match(res.json().message, /upgrade to version 0\.2\.0/);
    assert.equal(res.headers.deprecation, undefined);
    assert.equal(res.headers.sunset, undefined);
  });
});
