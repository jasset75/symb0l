# Symb0l API

API Service for Symb0l ecosystem.

## Documentation

- **[Architecture Guide](./ARCHITECTURE.md)** - Modular structure and separation of concerns

## Usage

```bash
pnpm dev
```

## API Versioning

The API follows **Semantic Versioning** and supports multiple versions simultaneously.

### Versioning Strategy

- **URL Structure**: `/v<major>.<minor>.<patch>/<resource>` (e.g., `/v0.2.0/quotes/AAPL`)
- **Aliases**: Shortcuts like `/v0` point to the latest stable version (e.g., `/v0/quotes` -> `/v0.2.0/quotes`).
- **Default**: omitting the version prefix (e.g., `/quotes`) routes to the current **stable** version.

### Response Headers

Responses from active versions include two version headers.

- `X-Resolved-Version`: The exact version serving the request (e.g., `0.2.0`).
- `X-API-Stable-Version`: The current stable version of the API.

### Deprecation and sunset

The API's `Deprecation` and `Sunset` headers conform to
[RFC 9745](https://www.rfc-editor.org/rfc/rfc9745.html#section-2.1) and
[RFC 8594](https://www.rfc-editor.org/rfc/rfc8594.html#section-3), respectively.
A deprecated version continues to serve requests. For example, both
`GET /v0.1.0/health` and its alias `GET /v0.1/health` return these headers.

```http
HTTP/1.1 200 OK
Deprecation: @1770508800
Sunset: Mon, 08 Feb 2027 00:00:00 GMT
Link: </v0.2.0/health>; rel="successor-version"
```

- `Deprecation` gives the effective deprecation date as `@` followed by Unix
  seconds. Here it means 8 February 2026 at 00:00 UTC. Clients that previously
  parsed this header as an HTTP date should use a Structured Field Date parser.
- `Sunset` gives the planned retirement time as an HTTP date. It is omitted
  until a date is announced. It may equal or follow the deprecation date
  ([RFC 9745, section 4](https://www.rfc-editor.org/rfc/rfc9745.html#section-4)).
- `Link` identifies the successor. To migrate from `/v0.1.0/health`, request
  `/v0.2.0/health` and read the stable version from `versions.stable` instead
  of the top-level `stableVersion`.

The announced date does not switch off the route. Once a version is
[explicitly retired](./ARCHITECTURE.md#sunsetted-version-policy), requests
return **410 Gone** with the stable version and upgrade guidance.

## Health Check

- `GET /health`: Returns the service health status and current version.
