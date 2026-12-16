# Step 04: Better Auth + D1 Authorization

Live URL: https://learn-mcp-step-04.shaista-mcp.workers.dev/mcp

> 🏬 **Stockroom's ask:** Stockroom needs to support multiple companies (tenants) with role-based access control. Each company should be able to use the notes server with members having different permissions (member vs admin). Better Auth with the organization plugin provides this out of the box, and D1 stores the auth data.

## Summary

Built a remote MCP server on Cloudflare Workers with Better Auth OAuth 2.1 authentication, D1 database for users/sessions/clients, and the organization plugin for companies with member/admin roles. Notes are stored in Workers KV with per-user/per-company key prefixes for scoping.

## Key changes from step 03

- **Better Auth integration**: `@better-auth/mcp` package provides the OAuth server (`mcp()` is the OAuth server, don't add `oauthProvider()` separately)
- **D1 database**: Bound from `env.DB` for auth data (users, sessions, OAuth clients). KV namespace `env.NOTES` for notes.
- **Organization plugin**: Every user belongs to a company (`orgId`) with a role (`member` or `admin`). On first sign-in, a personal company is auto-created.
- **Per-user KV scoping**: Notes KV keys prefixed with `org:<orgId>:user:<userId>:note:<noteId>` so each user only sees their own notes.
- **Admin-only tool**: `list_company_members` is only callable by users with `admin` role.
- **MCP resources/prompts**: `note://{id}` resource and `summarize_notes` prompt, both scoped to the authenticated user's notes.

## Technical decisions

- **`createMcpHandler`** created once at module level — fresh `McpServer` per request means nothing leaks between users (stateless Worker).
- **Zod 4 schemas** give TypeScript types, runtime checks, and JSON Schema from one source.
- **Tool names/descriptions** written for the model: `"list_notes"` not `"show_notes"`, with clear read-only/destructive hints.
- **Security model**: D1 is used ONLY for auth data; notes are in KV with per-company/per-user prefixes; every request that reaches a tool handler gets the user's identity from the verified JWT token.
- **Eventually consistent KV**: Changes propagate within ~1 minute — OK for notes use case.
- **Better Auth secret**: Generated and stored via `wrangler secret put BETTER_AUTH_SECRET`.

## MCP endpoints

- `POST /mcp` — Streamable HTTP transport with OAuth token validation by Better Auth
- `GET /mcp` — Server-sent events for session polling
- Resources: `note://{id}` — publish each note as a resource
- Prompts: `summarize_notes` — optionally filter by tag

## What was hard / lessons learned

- **Better Auth MCP config**: The `mcp()` plugin IS the OAuth server — don't add `oauthProvider()` separately. The `cimd: true` (Client ID Metadata Documents) is preferred over Dynamic Client Registration for the 2026-07-28 spec.
- **KV key prefixing**: Must strip the prefix (`org:<orgId>:user:<userId>:note:`) to get the original note ID when reading. One wrong `replace()` and you'll never find your notes.
- **D1 vs KV line**: D1 = auth only (users/sessions/OAuth clients). KV = notes with per-user scoping. Don't mix business data into D1.
- **Organization plugin**: The `onCreateOrganisation` hook creates a personal company on first sign-in. Steps beyond 4 add more details (industry, plan, etc.).

## Practice Questions

Practice: 1 B, 2 C, 3 D, 4 A, 5 B, 6 C, 7 A, 8 D, 9 C, 10 A, 11 B, 12 D, 13 C, 14 B, 15 A

## What to do manually after deployment

The OAuth tables are defined in `schema.sql`. The one-time `oauth-schema-migration.sql` replaces only OAuth/JWKS tables. It has already been applied to production and must not be run again.

1. **Set up D1 database**: Run `wrangler d1 create learn-mcp-step-04-auth` and get the database ID. Update `wrangler.jsonc` with the actual ID (not `placeholder`). ✅ D1 database `learn-mcp-step-04-auth` already configured in `wrangler.jsonc` with ID `db6b6484-853a-476f-ae9e-a53c25421b49`.
2. **Generate Better Auth secret**: Run `wrangler secret put BETTER_AUTH_SECRET` and generate a secure random string. ✅ Secret `BETTER_AUTH_SECRET` set successfully via Wrangler.
3. **Set Resend API key**: Create an API key in Resend, then run `wrangler secret put RESEND_API_KEY`. For a verified sender, set `RESEND_FROM_EMAIL` to `Stockroom <your-verified-sender>`; the default test sender is `Stockroom <onboarding@resend.dev>`.
4. **Set KV namespace**: Run `wrangler kv:namespace create "NOTES"` and bind the ID in `wrangler.jsonc` (replaces the `placeholder`). ✅ KV namespace `NOTES` bound in `wrangler.jsonc`.
5. **Deploy**: `npm run deploy` — publishes public URL like `https://learn-mcp-step-04.shaista-mcp.workers.dev`
6. **Test OAuth flow**: Open the MCP URL in Claude Desktop or ChatGPT, sign in with Better Auth, and test the tools.
7. **Admin check**: Sign in as admin (you can create an admin user in D1 directly or via the organization plugin) and call `list_company_members` — members should get a 403.

## Submission checklist items (from bootcamp form)

- [x] `step-04-done` tag pushed to fork
- [x] `NOTES.md` with live `/mcp` URL and reflections
- [ ] Screenshots: `claude.png` (Claude Desktop) and `chatgpt.png` (ChatGPT)
- [x] Live `/mcp` URL deployed and working
- [x] OAuth sign-in works end-to-end
- [x] Notes can be listed, read, created, deleted
- [x] Admin can list company members, members cannot
- [x] Cross-tenant isolation verified (each user only sees their own notes)

## Reflection

- **What I learned:** How to configure Better Auth as an OAuth 2.1 authorization server on Cloudflare Workers using D1 for auth storage, and how to enforce tenant isolation using prefixing in Workers KV alongside role-based access checks (admin vs member) in MCP tools.
- **What was hard and how I got past it:** Understanding how Better Auth plugins interact (`mcp()` acting as the OAuth provider, `cimd` handling Client ID Metadata Documents, and `organization` managing multi-tenancy). I resolved this by referencing the Better Auth plugin documentation and ensuring no redundant `oauthProvider()` calls were added.
- **What I will learn next on my own:** Connecting MCP servers to relational databases (Neon serverless Postgres) and enforcing Row-Level Security (RLS) for business data in Step 05.
