# API Architecture

## Overview

This API follows a **modular architecture** with strict **separation of concerns** to improve maintainability, testability, and scalability.

## Core Principles

### Separation of Concerns

Each module is divided into three distinct layers:

1. **Schemas** (`*.schema.ts`) - Data structure definitions
2. **Handlers** (`*.handler.ts`) - Business logic and request handling
3. **Routes** (`*.routes.ts`) - HTTP routing and schema wiring

### No Cross-Layer Dependencies

- **Schemas** must not import Fastify or handlers
- **Handlers** must not import routes
- **Routes** only wire schemas and handlers together

---

## Directory Structure

```
src/
├── app.ts                    # Fastify instance setup
├── server.ts                 # Entry point (starts server)
├── modules/                  # Feature modules
│   ├── health/
│   │   ├── health.schema.ts  # TypeBox schemas + route schemas
│   │   ├── health.handler.ts # Request handlers
│   │   ├── health.routes.ts  # Route registration
│   │   └── index.ts          # Module exports
│   └── quotes/
│       ├── quotes.schema.ts  # TypeBox schemas + route schemas
│       ├── quotes.handler.ts # Request handlers
│       ├── quotes.routes.ts  # Route registration
│       └── index.ts          # Module exports
├── plugins/                  # Fastify plugins
├── schemas/                  # Shared schemas
└── services/                 # Business services
```

---

## Module Anatomy

### Schema Layer (`*.schema.ts`)

**Purpose**: Define all data structures and route schemas

**Responsibilities**:

- TypeBox schema definitions
- Type exports via `Static<>`
- Complete route schema objects (params, response, description, tags)

**Example**:

```typescript
// Data schema
export const QuoteSchema = Type.Object({
  symbol: Type.String(),
  price: Type.Number(),
  // ...
});

export type QuoteType = Static<typeof QuoteSchema>;

// Route schema
export const GetQuoteRouteSchema = {
  description: "Get a stock quote by symbol",
  tags: ["quotes"],
  params: QuoteParamsSchema,
  response: {
    200: { ...Type.Ref("Quote") },
    ...StandardErrorResponses,
  },
} as const;
```

**Rules**:

- ✅ Import from `@sinclair/typebox`
- ✅ Import shared schemas from `schemas/common.ts`
- ❌ No Fastify imports
- ❌ No handler imports

---

### Handler Layer (`*.handler.ts`)

**Purpose**: Implement business logic and request handling

**Responsibilities**:

- Extract and validate request data
- Call services/external APIs
- Handle errors
- Return typed responses

**Example**:

```typescript
export async function getQuote(
  request: FastifyRequest<{ Params: QuoteParamsType }>,
  reply: FastifyReply,
): Promise<QuoteType> {
  const { symbol } = request.params;

  const quote = await request.server.quoteService.getQuote(symbol);

  if (!quote) {
    return reply.notFound(`Quote not found: ${symbol}`);
  }

  return quote;
}
```

**Rules**:

- ✅ Import types from schema layer
- ✅ Use Fastify helpers (`reply.notFound()`, etc.)
- ✅ Proper TypeScript typing
- ❌ No inline schemas
- ❌ No route registration

---

### Route Layer (`*.routes.ts`)

**Purpose**: Wire schemas and handlers to HTTP endpoints

**Responsibilities**:

- Register routes with Fastify
- Connect route schemas to handlers
- Handle route-level configuration (versioning, Swagger visibility)

**Example**:

```typescript
export async function quoteRoutes(
  fastify: FastifyInstance,
  opts: FastifyPluginOptions & { hideFromSwagger?: boolean },
) {
  const server = fastify.withTypeProvider<TypeBoxTypeProvider>();

  server.get(
    "/:symbol",
    {
      schema: {
        ...GetQuoteRouteSchema,
        hide: opts.hideFromSwagger,
      },
    },
    getQuote,
  );
}
```

**Rules**:

- ✅ Import route schemas from schema layer
- ✅ Import handlers from handler layer
- ✅ Minimal logic (only wiring)
- ❌ No inline schemas
- ❌ No business logic

---

## Version Management

### Version Configuration Pattern

Actual configuration is separated into three files for maintainability:

1. **Data** (`api-version.data.ts`): Single source of truth, contains only data.
2. **Schema** (`api-version.schema.ts`): TypeBox definitions.
3. **Logic** (`api-version.config.ts`): Validation and export.

```typescript
// api-version.data.ts
export const API_VERSION_DATA = {
  stable: "0.2.0",
  aliases: { v0: "0.2.0" },
  supported: ["0.1.0", "0.2.0"],
  // ...
} as const;
```

**Benefits**:

- **Separation of Concerns**: Data is isolated from logic.
- **Type Safety**: Full TypeScript validation at compile time.
- **Runtime Validation**: Config is validated against schema on load.
- **Maintainability**: Easy to update versions without touching code.

### Swagger Visibility

Only the **canonical version** appears in Swagger documentation:

```typescript
server.get(
  "/",
  {
    schema: {
      ...config.routeSchema,
      hide: opts.hideFromSwagger, // Set by versioned-routes plugin
    },
  },
  config.handler,
);
```

### Deprecation and retirement dates

In [the version configuration](./src/config/api-version.data.ts), keep an
active deprecated version in `supported` and set `deprecatedAt` under its
`deprecated` entry. Omit `sunset` until a retirement date is known. Both
values use UTC with whole seconds (`YYYY-MM-DDTHH:mm:ssZ`). Startup validation
rejects invalid dates and a sunset earlier than deprecation.

The [version headers plugin](./src/plugins/version-headers.plugin.ts) sends
the [RFC 9745 and RFC 8594 headers](./README.md#deprecation-and-sunset).
The [response tests](./src/plugins/version-headers.test.ts) exercise both
the exact route and the minor alias. The [configuration tests](./src/config/versions.config.validation.test.ts)
cover the date boundaries.

### Sunsetted Version Policy

Retirement is explicit. After reviewing migration and support commitments,
remove the version from `supported` and `deprecated` and add it to `sunsetted`.
The server never retires a version just because the announced date has passed.

Sunsetted versions are intentionally kept as registered routes so requests can return a **410 Gone** response instead of a generic **404 Not Found**.

This behavior provides explicit migration signaling to API consumers:

- **410 Gone**: version existed but was removed and must be upgraded
- **404 Not Found**: route/version mismatch with no migration context

Implementation notes:

- Versioned routes are still mounted for configured sunsetted versions.
- `version-headers` enforces the `410 Gone` response and upgrade guidance.

---

## Adding a New Endpoint

Before implementation, apply this checklist when needed:
- New service/dependency: instantiate in `src/infrastructure/di/container.ts`, decorate in `src/plugins/di.plugin.ts`, and declare type in `src/types/fastify.d.ts`.
- New initialization plugin: place it in `src/plugins/` and declare `dependencies` in `fp(...)` for load order.
- New route module: register through `src/plugins/routes.plugin.ts` using `registerVersionedRoutes`.

### 1. Create Schema File

```typescript
// src/modules/example/example.schema.ts
import { Type, Static } from "@sinclair/typebox";

export const ExampleSchema = Type.Object({
  id: Type.String(),
  name: Type.String(),
});

export type ExampleType = Static<typeof ExampleSchema>;

export const GetExampleRouteSchema = {
  description: "Get example by ID",
  tags: ["example"],
  params: Type.Object({ id: Type.String() }),
  response: {
    200: ExampleSchema,
    ...StandardErrorResponses,
  },
} as const;
```

### 2. Create Handler File

```typescript
// src/modules/example/example.handler.ts
import { FastifyRequest, FastifyReply } from "fastify";
import { ExampleType } from "./example.schema.js";

export async function getExample(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
): Promise<ExampleType> {
  // Business logic here
  return { id: request.params.id, name: "Example" };
}
```

### 3. Create Routes File

```typescript
// src/modules/example/example.routes.ts
import { FastifyInstance, FastifyPluginOptions } from "fastify";
import { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { GetExampleRouteSchema } from "./example.schema.js";
import { getExample } from "./example.handler.js";

export async function exampleRoutes(
  fastify: FastifyInstance,
  opts: FastifyPluginOptions & { hideFromSwagger?: boolean },
) {
  const server = fastify.withTypeProvider<TypeBoxTypeProvider>();

  server.get(
    "/:id",
    {
      schema: {
        ...GetExampleRouteSchema,
        hide: opts.hideFromSwagger,
      },
    },
    getExample,
  );
}
```

### 4. Create Index File

```typescript
// src/modules/example/index.ts
export { exampleRoutes } from "./example.routes.js";
export * from "./example.schema.js";
export * from "./example.handler.js";
```

### 5. Register in App

```typescript
// src/plugins/routes.plugin.ts
import { exampleRoutes } from "../modules/example/index.js";

await fastify.register(registerVersionedRoutes, {
  basePath: "/example",
  routePlugin: exampleRoutes,
  minVersion: "0.2.0", // optional
});
```

---

## Benefits of This Architecture

### Maintainability

- Clear file organization
- Easy to locate code
- Predictable structure

### Testability

- Handlers can be tested in isolation
- Schemas can be validated independently
- Routes can be integration tested

### Scalability

- Add new endpoints without touching existing code
- Version management through configuration
- No code duplication

### Type Safety

- Full TypeScript coverage
- Schema-driven types via `Static<>`
- Compile-time validation

### Documentation

- Swagger auto-generated from schemas
- Self-documenting route schemas
- Clear separation of concerns

---

## Standard Patterns

### Canonical Symbol vs Provider Symbol

The API uses a canonical internal symbol (`symbol_code`) and resolves provider-specific formats at runtime.

- `symbol_code`: stable internal identifier (e.g. `EURUSD`)
- `provider_symbol`: external provider format (e.g. Twelve `EUR/USD`)

Resolution flow:

1. Validate canonical symbols against `listing`.
2. Resolve canonical → provider symbols from `listing_provider_symbol`.
3. Query the provider with provider symbols.
4. Normalize provider response back to canonical `symbol_code`.

This avoids leaking provider-specific symbol rules into API contracts and keeps filtering/query params stable.

### Partial Failures & Embedded Errors

For resources that aggregate data from multiple sources (e.g. Listings with Quotes), we use the **Wrapper Pattern** to handle partial failures gracefully without breaking the entire response.

Instead of nullable fields (which are ambiguous), we handle critical side-loaded data with a result wrapper:

```typescript
type Result<T> =
  | { status: "success"; data: T }
  | { status: "error"; error: { code: string; message: string } }
  | { status: "not_found" };
```

**Example (Listings with Quotes):**

```json
{
  "symbol_code": "AAPL",
  "quote": {
    "status": "success",
    "data": { "price": 150.00, ... }
  }
}
```

If the quote provider fails:

```json
{
  "symbol_code": "AAPL",
  "quote": {
    "status": "error",
    "error": { "code": "provider_error", "message": "Timeout" }
  }
}
```
