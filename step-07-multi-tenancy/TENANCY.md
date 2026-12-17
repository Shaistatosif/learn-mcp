# TENANCY.md — Isolation Model Decision Record

## The Three Isolation Models Compared

| Model | Isolation | Cost | Migrations | Noisy Neighbours | Backups | Compliance |
|-------|-----------|------|------------|------------------|---------|------------|
| **Shared schema + RLS** | Row-level via Postgres policies (`USING` + `WITH CHECK` on `current_setting('app.tenant_id', true)`) | Low — one database, one Hyperdrive config | Single migration run across all tenants | Possible — one tenant's heavy import can slow others | One backup covers all | Good for most B2B/SMB needs |
| **Schema per tenant** | Schema-level separation | Medium — one database, many schemas | Each migration runs once per schema (n times) | Possible — same shared instance | Per-schema backups complex | Moderate — logical separation only |
| **Database per tenant (Neon project)** | Full database separation | High — one Hyperdrive config + database per enterprise tenant | Each migration runs on each dedicated database | Minimal — separate databases | Per-database Neon backups | Best — satisfies enterprise data residency |

## Decision

**Shared schema + row-level security for most companies, dedicated Neon database for "enterprise" tier.**

Rationale:
- Small distributors (Stockroom's primary customers) don't need physical separation; RLS with `set_config('app.tenant_id', ...)` per transaction is proven in step 06 and easy to audit.
- One large retailer demanded its own database for compliance — that company gets an enterprise tier with a dedicated Neon database and its own Hyperdrive config.
- Shared tables mean one migration script serves all shared tenants; dedicated databases run the same numbered migrations via a single script.
- Hyperdrive query caching is off everywhere (step 06 requirement), because cached queries don't see `set_config('app.tenant_id', ...)`.
- The current Worker is wired only to the shared Hyperdrive binding. Enterprise tenants fail closed until a dedicated Hyperdrive binding is configured.

## Places the Server Touches Company Data, and How Each Gets Tenant Context

| Layer | Company Data | How Tenant Context Reaches It |
|-------|-------------|------------------------------|
| **MCP tools** (`list_orders`, `get_sales_summary`, `create_order`) | Orders, order items, products, customers | Every query runs inside a transaction that calls `set_config('app.tenant_id', orgId, true)` |
| **Hyperdrive bindings** | All Neon queries | Shared `HYPERDRIVE` for shared-tier; enterprise access is rejected until its dedicated binding is configured |
| **Better Auth (D1)** | Users, sessions, accounts, memberships | `membership` table queried per request to resolve `orgId`, `role` from verified token |
| **Workers KV** | Not currently bound | `tenantKey()` is available for future per-company cache keys |
| **Durable Objects** (future steps) | Per-key state (rate limits, drafts) | Object names built with `tenantObjectName(ctx)` → includes orgId |
| **Queue messages / Workflow runs / Tasks / Events** | Background work payloads | `TenantEnvelope` type `{ orgId, userId, requestId }` carried with every message |
| **Logs** | Audit trail | Every log line tagged with `org:<orgId>` |

No tool accepts `org_id` or `user_id` as input — the tenant context is resolved once per request from the verified token.

## Verification Status

`npm test` currently covers tenant resolution from verified claims and D1 membership, rejects revoked membership and invalid tenant tiers, ignores an untrusted tenant claim, and verifies that the RLS context is set in the same transaction as the business query.

These are unit tests, not a live two-tenant Neon integration suite. Before claiming full cross-tenant isolation coverage, add database-backed tests for guessed IDs, unfiltered queries, member removal, and tenant-specific writes against two seeded organizations.
