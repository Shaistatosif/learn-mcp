# Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security

Make the MCP server's data access production-ready. We connect Cloudflare Hyperdrive to pool and speed up Postgres connections from Workers, split Neon into a branch per environment, set up a least-privilege database role for the server, add paginated list tools with filters and summary tools that fit the model's context, build transactional write tools that validate and run in a transaction, and turn on row-level security (RLS) so the database itself keeps each company's rows apart.

> 🏬 **Stockroom's ask:** Stockroom is growing. Customer companies have thousands of orders, and multiple staff are writing orders at the same time. The server needs to pool database connections so it doesn't hit Neon limits, transactions must ensure headers and lines save together or fail together, and row-level security must guarantee at the database level that no company can ever read or write another company's data.

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [19.1 Why move the data out of the code?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/why-a-database-now/). Moving from key-value to a relational database.
- [19.2 Tables, rows, and relationships](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-relationships/). Relational schema design for business apps.
- [19.3 How do models talk to databases?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/how-models-talk-to-databases/). Designing tools for queries and writes.
- [19.4 Keeping each company's data apart](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tenant-isolation/). Multi-tenancy in shared database tables.
- [19.5 Row-level security: the database as guard](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/). Enforcing isolation via PostgreSQL RLS.
- [19.6 Connection pooling at the edge](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/connection-pooling/). Cloudflare Hyperdrive and serverless Postgres connections.
- [19.7 Transactions that never leave half a record](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/transactions/). Ensuring data integrity with ACID transactions.
- [Field guide F4, Neon and Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-neon/#f4-neon-and-postgres-from-zero). Setting up Neon branches, least-privilege roles, and Hyperdrive.

**Official docs.** Keep these open while you build:

- [Cloudflare Hyperdrive](https://developers.cloudflare.com/hyperdrive/). Connecting Workers to Postgres with connection pooling and query caching.
- [Neon: Branching](https://neon.tech/docs/manage/branching). Creating development and production branches in Neon.
- [Neon: Row-Level Security](https://neon.tech/docs/security/row-level-security). Setting up RLS policies with Postgres.
- [Kysely Query Builder](https://kysely.dev/). Type-safe SQL query builder for TypeScript.

## Why this step matters

In step 5, we connected our server to Neon and wrote basic read-only tools. But a production app needs to handle concurrent requests without exhausting database connections (Hyperdrive), protect data integrity with transactions, ensure multi-tenant isolation at the database layer (Row-Level Security), and restrict server permissions to least-privilege roles.

## Why this technology in an MCP server: Hyperdrive, Transactions, and RLS

- **What it is.** Cloudflare Hyperdrive pools Postgres connections at the edge. Neon branching allows isolated database environments. Row-Level Security (RLS) enforces security policies directly inside PostgreSQL.
- **Why an MCP server uses it.** Workers are serverless and spin up many instances, which can overwhelm database connection limits. Hyperdrive pools connections. RLS ensures that even if application code has a bug, the database prevents cross-tenant data access.
- **What it solves.** Connection exhaustion, half-written business records (e.g., an order header without items), and data leaks between tenants.
- **Alternatives.** Direct pooled connections via `@neondatabase/serverless`, application-level `WHERE org_id = ?` filters, or separate database instances per tenant.
- **In the Agent Factory Stack.** Neon + Hyperdrive + RLS is the relational data foundation of the stack. See [The Agent Factory Stack](../docs/agent-factory-stack.md) in the stack guide.

## What you will learn

- Set up and configure Cloudflare Hyperdrive to pool and accelerate Postgres connections from Workers
- Turn off Hyperdrive query caching (`query_caching: "off"`) so tenant context settings (`set_config`) are never cached incorrectly
- Create a Neon branch per environment (`dev` and `prod`)
- Set up a least-privilege database role for the MCP server without `BYPASSRLS`
- Implement paginated list tools with filters and cursor pagination
- Build summary tools that fit the model's context window
- Implement transactional write tools that validate and save related records (e.g., order and items) atomically
- Enable Row-Level Security (RLS) on all business tables with `USING` and `WITH CHECK` clauses

## What you will build

The sales data server from step 5, now production-ready with Hyperdrive connection pooling, least-privilege roles, transactional writes, and Row-Level Security enforcing tenant isolation at the database level.

## Key concepts

- **Hyperdrive**: Cloudflare's service that pools and accelerates database connections from Workers.
- **Query Caching**: Must be turned off in Hyperdrive when using session-level tenant configuration like `set_config`.
- **Neon Branching**: Instant copy-on-write branches of your Postgres database for development and production.
- **Least-Privilege Role**: A database role with only the necessary permissions and no `BYPASSRLS`.
- **Row-Level Security (RLS)**: PostgreSQL feature that restricts rows returned or modified based on policies.
- **USING vs WITH CHECK**: `USING` restricts which rows can be read/updated/deleted; `WITH CHECK` restricts which rows can be inserted/updated.
- **Transactional Writes**: Executing multiple database operations inside a single transaction so all succeed or all fail together.
- **Cursor Pagination**: Efficient pagination using an opaque cursor rather than deep `OFFSET`.

## Outline

1. Setting up Cloudflare Hyperdrive and turning off query caching
2. Creating and migrating Neon database branches
3. Configuring least-privilege database roles and verifying `NOBYPASSRLS`
4. Implementing the `forTenant` helper with `set_config('app.tenant_id', ...)`
5. Building paginated list tools with filters and cursor pagination
6. Building summary tools for sales data
7. Building transactional write tools (`create_order`)
8. Enabling Row-Level Security (RLS) and testing tenant isolation

## Prerequisites

- [Step 5](../step-05-relational-databases/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, paste the prompts below as your brief, then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop.

**1. Copy your step 5 code into `step-06-neon-production/` and set it up.**

```text
Copy my step-05 code into step-06-neon-production/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-06 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

Apply the Better Auth tables to this step's D1 database as well; creating the D1 binding alone does not create the login tables:

```powershell
npx wrangler d1 execute learn-mcp-step-06-auth --remote --file=d1-auth-schema.sql
```

Apply the sales tables and RLS policies to the Neon database configured by
`NEON_DB_URL` in `.dev.vars`:

```powershell
npm run migrate:neon
```

**2. Configure Hyperdrive and Neon Branching.**

Use a PostgreSQL wire-protocol driver such as Postgres.js with Hyperdrive; the
Neon `neon()` helper uses HTTP and is not the Hyperdrive connection driver.
The Worker enables `nodejs_compat` for the database driver.

```text
Help me configure Cloudflare Hyperdrive in wrangler.jsonc pointing to our production Neon branch, and ensure query caching is explicitly turned off ("query_caching": "off") so tenant context settings are never cached.
```

**3. Set up Least-Privilege Roles and RLS.**

```text
Create a least-privilege database role (stockroom_connector) without BYPASSRLS, and update our schema with full business tables (product, customer, order, order_item, etc.) and enable FORCE ROW LEVEL SECURITY with USING and WITH CHECK policies based on current_setting('app.tenant_id', true).
```

**4. Implement Transactional Writes and Tenant Scoping.**

```text
Update src/index.ts to use Hyperdrive, implement the forTenant helper that opens a transaction, sets app.tenant_id, and runs queries. Build paginated list tools with filters, sales summary tools, and transactional write tools like create_order that validate and save header and items atomically.
```

**5. Test and Deploy.**

```text
Run tests to verify tenant isolation, least-privilege enforcement, and transactional writes. Deploy to Cloudflare Workers and test via MCP.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)
- Keep Neon credentials and local database URLs in the git-ignored `.dev.vars`, never in `wrangler.jsonc` or source control.

## Practice questions

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen scenario questions, written like the exam's: each has four options and one right answer. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` before you open the answers, then mark them.

**1.** Why must Hyperdrive query caching be turned off when using session-level tenant configuration like `set_config('app.tenant_id', ...)`? *Choose one.*
- **A.** Because query caching prevents any SQL execution in Cloudflare Workers.
- **B.** Because a cached query result might be returned for a different tenant whose connection shares the same pool state.
- **C.** Because Neon does not support query caching under any circumstances.
- **D.** Because query caching increases database storage requirements exponentially.

**2.** What is the purpose of the `FORCE ROW LEVEL SECURITY` modifier on a PostgreSQL table? *Choose one.*
- **A.** It forces RLS policies to apply even to the table owner and superusers (except roles with BYPASSRLS).
- **B.** It automatically indexes all columns for faster query performance.
- **C.** It deletes all rows that do not match the current tenant ID.
- **D.** It converts the table from relational to document storage.

**3.** In a multi-tenant application using PostgreSQL RLS, what does the `USING` clause in a policy control? *Choose one.*
- **A.** Which rows can be inserted into the table.
- **B.** Which database user owns the table.
- **C.** Which existing rows can be read, updated, or deleted by a query.
- **D.** Which columns are encrypted at rest.

**4.** Why do we use a least-privilege database role without `BYPASSRLS` for the MCP server connection? *Choose one.*
- **A.** To ensure that RLS policies are always strictly enforced and cannot be accidentally bypassed by the application connection.
- **B.** To allow the server to drop and recreate database tables at will.
- **C.** To make database queries run without any authentication.
- **D.** To prevent the server from executing transactions.

**5.** What is the main benefit of Cloudflare Hyperdrive in a serverless Worker architecture? *Choose one.*
- **A.** It replaces the relational database with edge storage.
- **B.** It pools and accelerates database connections, avoiding connection exhaustion in serverless functions.
- **C.** It automatically generates TypeScript types from SQL schemas.
- **D.** It encrypts all database traffic using quantum cryptography.

**6.** When implementing cursor pagination instead of offset pagination for large tables, what is the primary advantage? *Choose one.*
- **A.** Cursors allow jumping directly to page 1,000 without scanning preceding rows.
- **B.** Cursors avoid performance degradation on deep pages and handle concurrent insertions/deletions stably.
- **C.** Cursors require zero memory on the client side.
- **D.** Cursors eliminate the need for primary key indexes.

**7.** Why must related records like an order header and its order items be created inside a single database transaction? *Choose one.*
- **A.** To ensure ACID guarantees so that either both succeed or neither is saved, preventing orphan records.
- **B.** To make the database execute queries 100 times faster.
- **C.** Because PostgreSQL does not allow inserting into two tables separately.
- **D.** To bypass row-level security checks during writes.

**8.** How does `set_config('app.tenant_id', $1, true)` behave when no tenant ID is provided? *Choose one.*
- **A.** It defaults to the master administrator tenant.
- **B.** It throws a fatal database exception and crashes the Worker.
- **C.** When `current_setting('app.tenant_id', true)` returns null or empty, RLS policies match no rows, failing closed securely.
- **D.** It disables RLS for the duration of the request.

**9.** What is a Neon database branch primarily used for in development and production workflows? *Choose one.*
- **A.** Creating instant copy-on-write database copies for dev, staging, and production without duplicating storage upfront.
- **B.** Backing up database logs to Amazon S3.
- **C.** Translating SQL queries from PostgreSQL to MySQL syntax.
- **D.** Managing Cloudflare Worker DNS records.

**10.** When designing tool responses for an AI model, why should you avoid returning thousands of raw rows in a single tool call? *Choose one.*
- **A.** Because SQLite databases cannot store more than 1,000 rows.
- **B.** Because it overwhelms the model's context window and leads to poor reasoning or token truncation.
- **C.** Because MCP specifications forbid returning arrays larger than 10 items.
- **D.** Because network protocols block responses larger than 1 kilobyte.

**11.** What role does Kysely play in our Cloudflare Worker MCP server? *Choose one.*
- **A.** It acts as an OAuth authentication provider.
- **B.** It provides type-safe SQL query building and execution against PostgreSQL.
- **C.** It renders React UI components in the chat interface.
- **D.** It manages Cloudflare D1 database migrations.

**12.** If a query runs without setting `app.tenant_id` in the transaction, what do the RLS policies do? *Choose one.*
- **A.** They return all rows from all tenants.
- **B.** They return zero rows because the tenant ID check fails, failing closed securely.
- **C.** They prompt the user for a password in the terminal.
- **D.** They automatically assign the rows to a default public tenant.

**13.** What does the `WITH CHECK` clause in a PostgreSQL RLS policy enforce? *Choose one.*
- **A.** That newly inserted or updated rows satisfy the policy condition.
- **B.** That database backups complete successfully every night.
- **C.** That user passwords meet complexity requirements.
- **D.** That query execution time does not exceed 5 seconds.

**14.** Why do we use migration files in our step folder rather than running raw SQL commands manually in production? *Choose one.*
- **A.** Because manual SQL commands are illegal on cloud databases.
- **B.** To ensure reproducible, version-controlled database schema changes across environments and team members.
- **C.** Because migration files automatically generate TypeScript front-end code.
- **D.** To prevent database tables from having primary keys.

**15.** What is the correct way to handle sensitive database connection strings in a Cloudflare Worker project? *Choose one.*
- **A.** Hardcode them directly in `src/index.ts` so they are easy to find.
- **B.** Store them in `git` history so other contributors can access them.
- **C.** Use Wrangler secrets for production and git-ignored `.dev.vars` for local development.
- **D.** Send them in plain text via MCP tool responses to the client.

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. B.** Hyperdrive query caching caches responses based on SQL text alone, unaware of session configuration like `set_config`. This could cause one tenant's cached results to be served to another tenant. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.6 Connection pooling at the edge](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/connection-pooling/)

**2. A.** `FORCE ROW LEVEL SECURITY` ensures policies apply even to the table owner, preventing accidental leaks if the connection uses an owner role. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.5 Row-level security: the database as guard](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/)

**3. C.** The `USING` clause specifies the condition evaluated for existing rows during SELECT, UPDATE, and DELETE operations. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.5 Row-level security: the database as guard](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/)

**4. A.** A least-privilege role without `BYPASSRLS` guarantees that RLS policies are enforced on every single query executed by the application. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [Field guide F4, Neon and Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-neon/#f4-neon-and-postgres-from-zero)

**5. B.** Hyperdrive maintains a persistent connection pool at Cloudflare's edge, preventing serverless functions from overwhelming database connection limits. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.6 Connection pooling at the edge](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/connection-pooling/)

**6. B.** Cursor pagination uses the last seen sort value as a bookmark, avoiding slow `OFFSET` scans and remaining stable even as rows are inserted or deleted. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [19.3 How do models talk to databases?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/how-models-talk-to-databases/)

**7. A.** Transactions provide ACID guarantees, ensuring that related records (like an order and its items) commit completely or roll back together if an error occurs. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.7 Transactions that never leave half a record](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/transactions/)

**8. C.** When `app.tenant_id` is not set or is null, `current_setting` returns null/empty, causing RLS policies to match no rows and thus failing closed securely. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.4 Keeping each company's data apart](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tenant-isolation/)

**9. A.** Neon branching enables instant, low-cost copy-on-write database branches for isolated development, testing, and production environments. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Field guide F4, Neon and Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-neon/#f4-neon-and-postgres-from-zero)

**10. B.** Large raw responses consume excessive tokens and exceed context windows, degrading the model's reasoning capability. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [19.3 How do models talk to databases?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/how-models-talk-to-databases/)

**11. B.** Kysely is a type-safe SQL query builder used to construct and execute queries in TypeScript against PostgreSQL. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.2 Tables, rows, and relationships](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-relationships/)

**12. B.** Without `app.tenant_id` set in the session, RLS policies match no rows, ensuring that unauthenticated or unscoped queries return empty results rather than leaking data. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.5 Row-level security: the database as guard](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/)

**13. A.** `WITH CHECK` specifies the condition that newly inserted or updated rows must satisfy to pass validation. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.5 Row-level security: the database as guard](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/)

**14. B.** Migration files provide a version-controlled, repeatable record of schema evolution across all environments. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.2 Tables, rows, and relationships](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-relationships/)

**15. C.** Secrets and connection strings must be kept out of code and git history, using Wrangler secrets for production and git-ignored `.dev.vars` locally. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [Field guide F4, Neon and Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-neon/#f4-neon-and-postgres-from-zero)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-06-neon-production/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] Hyperdrive is configured with query caching off (`"query_caching": "off"`)
- [ ] RLS policies and least-privilege roles are successfully applied
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Project defence recorded and its link added to this step's NOTES.md
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png`
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words
- [ ] Tagged `step-06-done` and pushed

---

[Previous step: Step 05 Relational Databases](../step-05-relational-databases/) · [Roadmap](../README.md) · [Next step: Step 07 Multi-Tenancy](../step-07-multi-tenancy/)
