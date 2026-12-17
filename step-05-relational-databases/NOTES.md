# Step 05: Relational Databases with Neon — Notes

## Implementation Summary
- Migrated business data (notes, organizations, and members) from Cloudflare Workers KV to **Neon Serverless Postgres**.
- Retained Cloudflare D1 exclusively for Better Auth and user session management using the Kysely adapter.
- Configured Neon SQL tagged template queries (`neonQuery`) with secure per-tenant and per-user filtering (`org_id` and `user_id`).
- Implemented robust Zod validation schemas for all tools (`list_notes`, `get_note`, `create_note`, `delete_note`, and `list_company_members`).
- Ensured strict role-based access control where company member listing (`list_company_members`) is restricted to admins only.

## Verification & Testing
- **TypeScript Typecheck**: Passed cleanly (`npm run build`).
- **Vitest**: All unit and integration tests passed successfully (`npm test`).

## Live URL / Testing Target
- Deployed MCP endpoint: https://learn-mcp-step-05.shaista-mcp.workers.dev/mcp
- Local testing via `wrangler dev` at endpoint `http://localhost:8787/mcp`.

## Deployment
- Better Auth uses the isolated Step 05 D1 database `learn-mcp-step-05-auth`.
- Business tables (`note`, `organization`, and `member`) are initialized in the configured Neon database.
- Production secrets are configured in Wrangler; secret values are not stored in this file.
- OAuth metadata, login page, and the unauthenticated MCP challenge were verified after deployment.
