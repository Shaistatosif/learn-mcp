import { z } from "zod";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { Kysely } from "kysely";
import { D1Dialect } from "kysely-d1";
import postgres from "postgres";
import { authErrorResponse } from "./auth-error";
import { getAuthUserId, resolveTenant, withTenant } from "./tenant";

interface Env {
  DB: D1Database;
  HYPERDRIVE: Hyperdrive;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_SECRET?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      if (!env.BETTER_AUTH_SECRET) {
        console.error("BETTER_AUTH_SECRET is not configured");
        return new Response("Server configuration error", { status: 500 });
      }

      const db = new Kysely({
        dialect: new D1Dialect({ database: env.DB }),
      });
      const pg = postgres(env.HYPERDRIVE.connectionString, {
        max: 5,
        fetch_types: false,
        prepare: false,
        connection: { application_name: "Cloudflare Hyperdrive" },
      });
      const baseURL = env.BETTER_AUTH_URL || new URL(request.url).origin;
      const mcpResource = `${baseURL.replace(/\/$/, "")}/mcp`;

      const auth = betterAuth({
        database: kyselyAdapter(db, { type: "sqlite" }),
        emailAndPassword: {
          enabled: true,
          revokeSessionsOnPasswordReset: true,
          sendResetPassword: async ({ user, url }) => {
            if (!env.RESEND_API_KEY) {
              throw new Error("RESEND_API_KEY is not configured");
            }
            const response = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                authorization: `Bearer ${env.RESEND_API_KEY}`,
                "content-type": "application/json",
              },
              body: JSON.stringify({
                from: env.RESEND_FROM_EMAIL || "Stockroom <onboarding@resend.dev>",
                to: [user.email],
                subject: "Reset your Stockroom password",
                text: `We received a request to reset your Stockroom password.\n\nReset it using this link:\n${url}\n\nIf you did not request this, you can ignore this email.`,
              }),
            });
            if (!response.ok) {
              throw new Error(`Resend failed to send the password reset email (${response.status})`);
            }
          },
        },
        plugins: [
          jwt(),
          mcp({
            loginPage: "/login",
            consentPage: "/consent",
            resource: mcpResource,
          }),
          organization(),
          cimd({
            fetchClientMetadataResource: async (input: RequestInfo | URL, init?: RequestInit) => {
              const response = await fetch(input, { ...init, redirect: "manual" });
              if (response.status === 304) return response;
              if (response.status >= 300 && response.status < 400) {
                throw new Error(`Redirect ${response.status} not allowed`);
              }
              if (!response.ok) {
                throw new Error(`Failed to fetch metadata: ${response.status}`);
              }
              return response;
            },
            metadataProfile: "mcp-2026-07-28",
          }),
        ],
        secret: env.BETTER_AUTH_SECRET,
        baseURL: baseURL,
        advanced: {
          cookiePrefix: "stockroom",
          database: {
            validateSchema: false,
          },
        },
      });

      const mcpHandler = createMcpHandler(async (mcpCtx) => {
        const userId = getAuthUserId(mcpCtx?.authInfo);
        let orgId: string | null = null;
        let role: "member" | "admin" = "member";

        const tenant = await resolveTenant(
          mcpCtx?.authInfo,
          async (userId) => {
            const membership = await env.DB.prepare(`
              SELECT m.organizationId AS organization_id, m.role
              FROM member m
              LEFT JOIN session s
                ON s.userId = m.userId
               AND s.activeOrganizationId = m.organizationId
              WHERE m.userId = ?
              ORDER BY
                CASE WHEN s.activeOrganizationId IS NOT NULL THEN 0 ELSE 1 END,
                s.updatedAt DESC,
                m.createdAt ASC
              LIMIT 1
            `).bind(userId).first<{ organization_id: string; role: string }>();

            return membership
              ? { organizationId: membership.organization_id, role: membership.role }
              : null;
          },
          async (orgId) => withTenant(pg, orgId, async (tx) => {
            const [record] = await tx`
              SELECT tier FROM tenants WHERE org_id = ${orgId}
            `;
            return record?.tier ?? null;
          }),
        );

        if (tenant?.tier === "enterprise") {
          throw new Error("Dedicated Hyperdrive is not configured for enterprise tenants");
        }
        if (tenant) {
          orgId = tenant.orgId;
          role = tenant.role;
        }

        const server = new McpServer({ name: "stockroom-sales", version: "2.1.0" });
        const mcpServer = server as any;

        // LIST ORDERS: list orders for your company, with optional filters and cursor pagination
        mcpServer.tool(
          "list_orders",
          "List orders for your company, with optional filters and cursor pagination.",
          z.object({
            limit: z.number().int().positive().optional().default(20),
            cursor: z.string().uuid().optional(),
            status: z.enum(["pending", "paid", "shipped", "cancelled"]).optional(),
            customerId: z.string().uuid().optional(),
            productId: z.string().uuid().optional(),
          }),
          async (input: {
            limit?: number;
            cursor?: string;
            status?: "pending" | "paid" | "shipped" | "cancelled";
            customerId?: string;
            productId?: string;
          }) => {
            if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
            if (!orgId) return { content: [{ type: "text", text: "Not a member of any company" }] };

            const { total, orders } = await withTenant(pg, orgId, async (tx) => {
              const conditions: string[] = [];
              const params: (string | number)[] = [];
              if (input.status) {
                params.push(input.status);
                conditions.push(`o.status = $${params.length}`);
              }
              if (input.customerId) {
                params.push(input.customerId);
                conditions.push(`o.customer_id = $${params.length}`);
              }
              if (input.productId) {
                params.push(input.productId);
                conditions.push(`EXISTS (
                  SELECT 1 FROM order_item oi
                  WHERE oi.order_id = o.id AND oi.product_id = $${params.length}
                )`);
              }
              if (input.cursor) {
                params.push(input.cursor);
                conditions.push(`(o.created_at, o.id) < (
                  SELECT cursor_order.created_at, cursor_order.id
                  FROM "order" cursor_order
                  WHERE cursor_order.id = $${params.length}
                )`);
              }
              const whereClause = conditions.length > 0
                ? `WHERE ${conditions.join(" AND ")}`
                : "";
              const countResult = await tx.unsafe(
                `SELECT COUNT(*) AS total FROM "order" o ${whereClause}`,
                params,
              );
              const total = Number(countResult[0]?.total ?? 0);

              const orderParams = [...params, input.limit ?? 20];
              const result = await tx.unsafe(
                `SELECT o.id, o.org_id, o.customer_id, o.status, o.total_cents, o.payment_id, o.created_at,
                        c.name AS customer_name, c.email AS customer_email
                 FROM "order" o
                 JOIN customer c ON o.customer_id = c.id
                 ${whereClause}
                 ORDER BY o.created_at DESC, o.id DESC
                 LIMIT $${orderParams.length}`,
                orderParams,
              );

              return {
                total,
                orders: result.map((order) => ({
                  id: order.id,
                  customerId: order.customer_id,
                  customerName: order.customer_name,
                  customerEmail: order.customer_email,
                  status: order.status,
                  totalCents: order.total_cents,
                  paymentId: order.payment_id,
                  createdAt: order.created_at,
                })),
              };
            });

            const nextCursor: string | null = total > (input.limit ?? 20)
              ? orders[orders.length - 1]?.id ?? null
              : null;

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    orders,
                    total,
                    nextCursor,
                    hasMore: nextCursor !== null,
                  }, null, 2),
                },
              ],
            };
          }
        );

        // GET SALES SUMMARY: totals by month, product, or customer
        mcpServer.tool(
          "get_sales_summary",
          "Get sales summary totals, filterable by month, product, or customer.",
          z.object({
            unit: z.enum(["month", "product", "customer"]).optional().default("month"),
            startDate: z.string().datetime().optional(),
            endDate: z.string().datetime().optional(),
            productId: z.string().uuid().optional(),
            customerId: z.string().uuid().optional(),
          }),
          async (input: {
            unit?: "month" | "product" | "customer";
            startDate?: string;
            endDate?: string;
            productId?: string;
            customerId?: string;
          }) => {
            if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
            if (!orgId) return { content: [{ type: "text", text: "Not a member of any company" }] };

            const unit = input.unit ?? "month";
            const summary = await withTenant(pg, orgId, async (tx) => {
              const conditions: string[] = [];
              const params: (string | number)[] = [];
              if (input.startDate) {
                params.push(Math.floor(new Date(input.startDate).getTime() / 1000));
                conditions.push(`o.created_at >= $${params.length}`);
              }
              if (input.endDate) {
                params.push(Math.floor(new Date(input.endDate).getTime() / 1000));
                conditions.push(`o.created_at <= $${params.length}`);
              }
              if (input.productId) {
                params.push(input.productId);
                conditions.push(unit === "product"
                  ? `p.id = $${params.length}`
                  : `EXISTS (
                      SELECT 1 FROM order_item oi_filter
                      WHERE oi_filter.order_id = o.id AND oi_filter.product_id = $${params.length}
                    )`);
              }
              if (input.customerId) {
                params.push(input.customerId);
                conditions.push(`o.customer_id = $${params.length}`);
              }

              const whereClause = conditions.length > 0
                ? `WHERE ${conditions.join(" AND ")}`
                : "";
              const groupExpression = unit === "month"
                ? `to_char(to_timestamp(o.created_at), 'YYYY-MM')`
                : unit === "product"
                  ? "p.name"
                  : "c.name";
              const source = unit === "product"
                ? `FROM "order" o
                   JOIN order_item oi ON oi.order_id = o.id
                   JOIN product p ON p.id = oi.product_id`
                : `FROM "order" o
                   JOIN customer c ON c.id = o.customer_id`;
              const totalExpression = unit === "product"
                ? "SUM(oi.price_cents * oi.quantity)"
                : "SUM(o.total_cents)";
              const result = await tx.unsafe(
                `SELECT ${groupExpression} AS group_key,
                        ${totalExpression} AS total_cents,
                        COUNT(DISTINCT o.id) AS order_count
                 ${source}
                 ${whereClause}
                 GROUP BY ${groupExpression}
                 ORDER BY total_cents DESC`,
                params,
              );

              return result.map((row) => ({
                key: row.group_key,
                totalCents: row.total_cents,
                orderCount: row.order_count,
              }));
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(summary, null, 2),
                },
              ],
            };
          }
        );

        // CREATE ORDER: validated, transactional order creation scoped to signed-in user
        mcpServer.tool(
          "create_order",
          "Create a new order with order items, validated and transactional.",
          z.object({
            customerId: z.string().uuid("Customer ID is required and must be a valid UUID"),
            items: z.array(z.object({
              productId: z.string().uuid("Product ID is required and must be a valid UUID"),
              quantity: z.number().int().positive().default(1),
              price_cents: z.number().int().positive(),
            })).min(1, "At least one item is required"),
          }),
          async (input: {
            customerId: string;
            items: { productId: string; quantity?: number; price_cents: number }[];
          }) => {
            if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
            if (!orgId) return { content: [{ type: "text", text: "Not a member of any company" }] };

            const now = Math.floor(Date.now() / 1000);
            const orderId = crypto.randomUUID();

            const totalCents = await withTenant(pg, orgId, async (tx) => {
              const [customer] = await tx`
                SELECT id FROM customer WHERE id = ${input.customerId}
              `;
              if (!customer) {
                throw new Error(`Customer ${input.customerId} not found for this company`);
              }

              await tx`
                INSERT INTO "order" (id, org_id, customer_id, status, total_cents, payment_id, created_at, updated_at)
                VALUES (${orderId}, ${orgId}, ${input.customerId}, 'pending', 0, null, ${now}, ${now})
              `;
              let totalCents = 0;
              for (const item of input.items) {
                const [product] = await tx`
                  SELECT id FROM product WHERE id = ${item.productId}
                `;
                if (!product) {
                  throw new Error(`Product ${item.productId} not found for this company`);
                }
                const qty = item.quantity ?? 1;
                const itemPrice = item.price_cents;
                totalCents += itemPrice * qty;

                const itemId = crypto.randomUUID();
                await tx`
                  INSERT INTO order_item (id, order_id, product_id, quantity, price_cents, created_at)
                  VALUES (${itemId}, ${orderId}, ${item.productId}, ${qty}, ${itemPrice}, ${now})
                `;
              }

              await tx`
                UPDATE "order"
                SET total_cents = ${totalCents}, updated_at = ${now}
                WHERE id = ${orderId}
              `;

              return totalCents;
            });

            return {
              content: [
                {
                  type: "text",
                  text: `Order created with ID: ${orderId}\nTotal: ${totalCents} cents across ${input.items.length} items`,
                },
              ],
            };
          }
        );

        // LIST MY COMPANIES: which companies the user belongs to
        mcpServer.tool(
          "list_my_companies",
          "List companies you belong to. To work in another company, reconnect and choose that company.",
          z.object({}),
          async () => {
            if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };

            const memberships = await env.DB.prepare(`
              SELECT organizationId AS organization_id, role
              FROM member
              WHERE userId = ?
              ORDER BY createdAt ASC
            `).bind(userId).all<{ organization_id: string; role: string }>();

            const companies = [];
            for (const membership of memberships.results) {
              const company = await withTenant(pg, membership.organization_id, async (tx) => {
                const [record] = await tx`
                  SELECT name, tier FROM tenants WHERE org_id = ${membership.organization_id}
                `;
                if (!record) {
                  throw new Error(`Tenant ${membership.organization_id} is missing from Neon`);
                }
                return {
                  orgId: membership.organization_id,
                  role: membership.role === "admin" ? "admin" : "member",
                  tier: record.tier,
                  name: record.name,
                };
              });
              companies.push(company);
            }

            return {
              content: [{ type: "text", text: JSON.stringify(companies, null, 2) }],
            };
          }
        );

        // GET COMPANY SETTINGS: read company settings under tenant RLS
        mcpServer.tool(
          "get_company_settings",
          "Get your company's settings (currency, fiscal year start, sales threshold).",
          z.object({}),
          async () => {
            if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
            if (!orgId) return { content: [{ type: "text", text: "Not a member of any company" }] };

            const settings = await withTenant(pg, orgId, async (tx) => {
              return tx`
                SELECT currency, fiscal_year_start, sales_threshold
                FROM company_settings
                WHERE org_id = ${orgId}
              `;
            });
            const [settingsRecord] = settings;
            if (!settingsRecord) {
              return { content: [{ type: "text", text: "No settings found for your company" }] };
            }
            return {
              content: [{ type: "text", text: JSON.stringify(settingsRecord, null, 2) }],
            };
          }
        );

        // UPDATE COMPANY SETTINGS: admin only
        mcpServer.tool(
          "update_company_settings",
          "Update company settings (currency, fiscal year start, sales threshold). Admin only.",
          z.object({
            currency: z.string().min(3).max(3).optional(),
            fiscal_year_start: z.string().optional(),
            sales_threshold: z.number().int().positive().optional(),
          }),
          async (input: {
            currency?: string;
            fiscal_year_start?: string;
            sales_threshold?: number;
          }) => {
            if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
            if (!orgId) return { content: [{ type: "text", text: "Not a member of any company" }] };
            if (role !== "admin") {
              return { content: [{ type: "text", text: "Admin role required" }] };
            }

            const updates: string[] = [];
            const values: (string | number)[] = [];
            if (input.currency) {
              values.push(input.currency);
              updates.push(`currency = $${values.length}`);
            }
            if (input.fiscal_year_start) {
              values.push(input.fiscal_year_start);
              updates.push(`fiscal_year_start = $${values.length}`);
            }
            if (input.sales_threshold !== undefined) {
              values.push(input.sales_threshold);
              updates.push(`sales_threshold = $${values.length}`);
            }

            if (updates.length === 0) {
              return { content: [{ type: "text", text: "No settings to update" }] };
            }

            const updated = await withTenant(pg, orgId, async (tx) => {
              return tx.unsafe(
                `UPDATE company_settings
                 SET ${updates.join(", ")}
                 WHERE org_id = $${values.length + 1}
                 RETURNING org_id`,
                [...values, orgId],
              );
            });
            if (updated.length === 0) {
              throw new Error(`Company settings for ${orgId} were not found`);
            }

            return { content: [{ type: "text", text: "Company settings updated" }] };
          }
        );

        return mcpServer;
      }, { legacy: "reject" });

      const protectedMcpHandler = requireMcpAuth(
        auth,
        (mcpRequest, accessTokenClaims) =>
          mcpHandler.fetch(mcpRequest, {
            authInfo: accessTokenClaims as any,
          }),
        { resource: mcpResource }
      );

      const url = new URL(request.url);
      const pathName = url.pathname;

      if (pathName === "/mcp" || pathName === "/mcp/") {
        if (request.method !== "POST") {
          return new Response("Method not allowed", {
            status: 405,
            headers: { allow: "POST" },
          });
        }
        return await protectedMcpHandler(request);
      }

      if (pathName.startsWith("/.well-known/") || pathName.startsWith("/api/auth/")) {
        try {
          return await auth.handler(request);
        } catch (error: unknown) {
          console.error("Auth error:", error instanceof Error ? error.stack : error);
          return authErrorResponse();
        }
      }

      if (pathName === "/login") {
        return new Response(
          `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign in to Stockroom</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 400px; margin: 80px auto; padding: 20px; }
    .button { display: inline-block; padding: 10px 20px; background: #3b82f6; color: white; text-decoration: none; border-radius: 6px; margin-top: 20px; border: none; cursor: pointer; font-size: 16px; }
    .button:hover { background: #2563eb; }
    .link-button { display: block; margin-top: 14px; padding: 0; border: 0; background: transparent; color: #2563eb; cursor: pointer; font: inherit; }
    input { display: block; width: 100%; padding: 10px; margin: 10px 0; box-sizing: border-box; border: 1px solid #ccc; border-radius: 4px; }
    .password-field { position: relative; margin: 10px 0; }
    .password-field input { margin: 0; padding-right: 44px; }
    .password-toggle { position: absolute; top: 50%; right: 8px; transform: translateY(-50%); padding: 5px; border: 0; background: transparent; color: #4b5563; cursor: pointer; line-height: 0; }
    .password-toggle:focus-visible { outline: 2px solid #2563eb; border-radius: 4px; }
    .password-toggle svg[hidden] { display: none; }
    .card { background: #f9fafb; padding: 20px; border-radius: 8px; border: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Sign in to Stockroom</h2>
    <p>Enter your details to create an account and sign in:</p>
    <form id="loginForm">
      <input type="email" id="email" placeholder="Email address" required>
      <div class="password-field">
        <input type="password" id="password" placeholder="Password" required>
        <button type="button" class="password-toggle" id="togglePassword" aria-label="Show password" aria-pressed="false">
          <svg class="eye-icon" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
          <svg class="eye-off-icon" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" hidden>
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path>
            <circle cx="12" cy="12" r="3"></circle>
            <path d="m3 3 18 18"></path>
          </svg>
        </button>
      </div>
      <button type="submit" class="button">Sign Up / Sign In</button>
      <button type="button" class="link-button" id="forgotPassword">Forgot password?</button>
    </form>
    <div id="status" style="margin-top: 15px; color: #059669; font-weight: bold;"></div>
  </div>

  <script>
    const passwordInput = document.getElementById('password');
    const togglePassword = document.getElementById('togglePassword');
    togglePassword.addEventListener('click', () => {
      const showPassword = passwordInput.type === 'password';
      passwordInput.type = showPassword ? 'text' : 'password';
      togglePassword.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
      togglePassword.setAttribute('aria-pressed', String(showPassword));
      togglePassword.querySelector('.eye-icon').hidden = showPassword;
      togglePassword.querySelector('.eye-off-icon').hidden = !showPassword;
    });

    document.getElementById('forgotPassword').addEventListener('click', async () => {
      const email = document.getElementById('email').value;
      const status = document.getElementById('status');
      if (!email) {
        status.style.color = '#dc2626';
        status.innerText = 'Enter your email address first.';
        return;
      }
      status.style.color = '#059669';
      status.innerText = 'Requesting password reset...';
      try {
        const response = await fetch('/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            redirectTo: window.location.origin + '/reset-password',
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || 'Password reset request failed');
        }
        status.innerText = data.message;
      } catch (error) {
        status.style.color = '#dc2626';
        status.innerText = 'Error: ' + error.message;
      }
    });

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      const oauthQuery = window.location.search.slice(1);
      const authBody = { email, password, name: 'Test User' };
      if (oauthQuery) authBody.oauth_query = oauthQuery;
      document.getElementById('status').innerText = 'Signing in...';

      try {
        let res = await fetch('/api/auth/sign-up/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(authBody)
        });
        if (!res.ok) {
          const signInBody = { email, password };
          if (oauthQuery) signInBody.oauth_query = oauthQuery;
          res = await fetch('/api/auth/sign-in/email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(signInBody)
          });
        }
        let data = {};
        const responseText = await res.text();
        try {
          const parsed = JSON.parse(responseText);
          if (parsed && typeof parsed === 'object') {
            data = parsed;
          }
        } catch {
          data = { message: res.statusText || 'Unknown error', status: res.status };
        }
        if (res.ok) {
          if (oauthQuery && data.redirect && data.url) {
            window.location.href = new URL(data.url, window.location.origin).href;
          } else if (oauthQuery) {
            throw new Error('Sign-in succeeded, but OAuth could not continue. Please reconnect from your MCP client.');
          } else {
            document.getElementById('status').innerText = 'Sign-in successful. Connect from your MCP client to authorize.';
          }
        } else {
          console.warn('Better Auth sign-in response:', data);
          document.getElementById('status').style.color = '#dc2626';
          document.getElementById('status').innerText = 'Error: ' + (data.message || data.error || data.error_description || res.statusText || 'Unknown error');
        }
      } catch (err) {
        document.getElementById('status').style.color = '#dc2626';
        document.getElementById('status').innerText = 'Error: ' + err.message;
      }
    });
  </script>
</body>
</html>`,
          { headers: { "content-type": "text/html" } }
        );
      }

      if (pathName === "/reset-password") {
        return new Response(
          `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset your Stockroom password</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 400px; margin: 80px auto; padding: 20px; }
    .card { background: #f9fafb; padding: 20px; border-radius: 8px; border: 1px solid #e5e7eb; }
    input { display: block; width: 100%; padding: 10px; margin: 10px 0; box-sizing: border-box; border: 1px solid #ccc; border-radius: 4px; }
    .button { display: inline-block; padding: 10px 20px; background: #3b82f6; color: white; border-radius: 6px; margin-top: 12px; border: none; cursor: pointer; font-size: 16px; }
    .button:hover { background: #2563eb; }
    form[hidden], a[hidden] { display: none !important; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Reset your password</h2>
    <form id="resetPasswordForm">
      <label for="newPassword">New password</label>
      <input type="password" id="newPassword" minlength="8" maxlength="128" autocomplete="new-password" required>
      <label for="confirmPassword">Confirm new password</label>
      <input type="password" id="confirmPassword" minlength="8" maxlength="128" autocomplete="new-password" required>
      <button type="submit" class="button">Set new password</button>
    </form>
    <div id="resetStatus" role="status" aria-live="polite" style="margin-top: 15px;"></div>
    <a id="loginLink" href="/login" hidden>Return to sign in</a>
  </div>
  <script>
    const resetForm = document.getElementById('resetPasswordForm');
    const resetStatus = document.getElementById('resetStatus');
    const resetToken = new URLSearchParams(window.location.search).get('token');

    if (!resetToken) {
      resetForm.hidden = true;
      resetStatus.innerText = 'This reset link is invalid or expired. Request a new one from the login page.';
    }

    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const newPassword = document.getElementById('newPassword').value;
      const confirmPassword = document.getElementById('confirmPassword').value;
      if (newPassword !== confirmPassword) {
        resetStatus.innerText = 'The passwords do not match.';
        return;
      }
      resetStatus.innerText = 'Updating password...';
      try {
        const response = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ newPassword, token: resetToken }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || data.code || 'Password reset failed');
        }
        resetForm.hidden = true;
        resetStatus.innerText = 'Password updated. You can now sign in.';
        document.getElementById('loginLink').hidden = false;
      } catch (error) {
        resetStatus.innerText = 'Error: ' + error.message;
      }
    });
  </script>
</body>
</html>`,
          { headers: { "content-type": "text/html" } }
        );
      }

      if (pathName === "/consent") {
        return new Response(
          `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Consent required</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 400px; margin: 80px auto; padding: 20px; }
    .button { display: inline-block; padding: 10px 20px; background: #3b82f6; color: white; border: 0; border-radius: 6px; margin-top: 20px; cursor: pointer; }
    .button:hover { background: #2563eb; }
    .deny { margin-left: 8px; padding: 10px 20px; background: #e5e7eb; border: 0; border-radius: 6px; cursor: pointer; }
    .warning { color: #dc2626; margin: 20px 0; padding: 10px; background: #fecaca; border-radius: 4px; }
  </style>
</head>
<body>
  <h2>Consent required</h2>
  <div class="warning">
    You are being asked to grant access to your notes. This will allow the MCP server to read and write your organization's notes.
  </div>
  <p>Client: <span id="client"></span></p>
  <p>Requested access: <span id="scopes"></span></p>
  <button type="button" class="button" id="grantConsent">Grant Access</button>
  <button type="button" class="deny" id="denyConsent">Deny</button>
  <div id="consentStatus" role="status" aria-live="polite"></div>
  <script>
    const oauthQuery = window.location.search.slice(1);
    const oauthParams = new URLSearchParams(window.location.search);
    document.getElementById('client').textContent = oauthParams.get('client_id') || 'MCP client';
    document.getElementById('scopes').textContent = oauthParams.get('scope') || 'standard access';

    async function submitConsent(accept) {
      const status = document.getElementById('consentStatus');
      status.innerText = 'Processing...';
      try {
        const response = await fetch('/api/auth/oauth2/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accept, oauth_query: oauthQuery }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error_description || data.message || 'Consent request failed');
        }
        if (!data.url) {
          throw new Error('Authorization server did not return a continuation URL');
        }
        window.location.href = new URL(data.url, window.location.origin).href;
      } catch (error) {
        status.innerText = 'Error: ' + error.message;
      }
    }

    document.getElementById('grantConsent').addEventListener('click', () => submitConsent(true));
    document.getElementById('denyConsent').addEventListener('click', () => submitConsent(false));
  </script>
</body>
</html>`,
          { headers: { "content-type": "text/html" } }
        );
      }

      if (pathName === "/") {
        return Response.redirect(new URL("/login", request.url), 302);
      }

      return new Response("Not Found", { status: 404 });
    } catch (error: unknown) {
      console.error("Unhandled fetch error:", error);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }
  }
};
