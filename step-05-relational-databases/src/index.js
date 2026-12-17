import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { Kysely } from "kysely";
import { D1Dialect } from "kysely-d1";
import { neon } from "@neondatabase/serverless";
import { authErrorResponse } from "./auth-error";
// Neon query will be initialized per request below.
export default {
    async fetch(request, env, ctx) {
        try {
            const db = new Kysely({
                dialect: new D1Dialect({ database: env.DB }),
            });
            const neonQuery = neon(env.NEON_DB_URL);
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
                // Schema checks disabled by default via config
                plugins: [
                    jwt(),
                    mcp({
                        loginPage: "/login",
                        consentPage: "/consent",
                        resource: mcpResource,
                    }),
                    organization(),
                    cimd({
                        fetchClientMetadataResource: async (input, init) => {
                            const response = await fetch(input, { ...init, redirect: "manual" });
                            if (response.status === 304)
                                return response;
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
                secret: env.BETTER_AUTH_SECRET || "placeholder-secret",
                baseURL: baseURL,
                advanced: {
                    cookiePrefix: "stockroom",
                    database: {
                        validateSchema: false,
                    },
                },
            });
            const mcpHandler = createMcpHandler(async (mcpCtx) => {
                let userId = null;
                let orgId = null;
                let role = "member";
                if (mcpCtx?.authInfo) {
                    const authInfo = mcpCtx.authInfo;
                    userId = authInfo.userId || authInfo.sub || null;
                    if (userId) {
                        try {
                            const membership = await neonQuery `
                SELECT organization_id, role FROM member WHERE user_id = ${userId}
              `;
                            const m = membership[0];
                            if (m) {
                                orgId = m.organization_id;
                                role = m.role === "admin" ? "admin" : "member";
                            }
                        }
                        catch (error) {
                            console.error("Error looking up membership:", error);
                        }
                    }
                }
                if (!orgId) {
                    orgId = userId ? `org-${userId}` : "org-placeholder";
                }
                const server = new McpServer({ name: "stockroom-notes", version: "2.0.0" });
                const mcpServer = server;
                mcpServer.tool("list_notes", "List your notes, scoped to your organization and user.", z.object({
                    limit: z.number().int().positive().optional().default(20),
                }), async (input) => {
                    if (!userId)
                        return { content: [{ type: "text", text: "Authentication required" }] };
                    const notes = await neonQuery `
              SELECT id, title, text, created_at
              FROM note
              WHERE org_id = ${orgId} AND user_id = ${userId}
              ORDER BY created_at DESC
              LIMIT ${input.limit ?? 20}
            `;
                    const notePromises = notes.map((n) => ({
                        id: n.id,
                        title: n.title,
                        text: n.text,
                        createdAt: n.created_at,
                    }));
                    return {
                        content: [{ type: "text", text: JSON.stringify(notePromises, null, 2) }],
                    };
                });
                mcpServer.tool("get_note", "Get a note by UUID, scoped to your organization and user.", z.object({
                    id: z.string().min(1, "Note ID is required"),
                }), async (input) => {
                    if (!userId)
                        return { content: [{ type: "text", text: "Authentication required" }] };
                    const note = await neonQuery `
              SELECT id, title, text, created_at
              FROM note
              WHERE id = ${input.id} AND org_id = ${orgId} AND user_id = ${userId}
            `;
                    if (note.length === 0) {
                        return { content: [{ type: "text", text: `Note ${input.id} not found` }] };
                    }
                    const n = note[0];
                    return {
                        content: [{ type: "text", text: `Title: ${n.title}\n\n${n.text}` }],
                    };
                });
                mcpServer.tool("create_note", "Create a new note, scoped to your organization and user.", z.object({
                    title: z.string().min(1, "Title is required").max(100),
                    text: z.string().min(1, "Note text is required"),
                }), async (input) => {
                    if (!userId)
                        return { content: [{ type: "text", text: "Authentication required" }] };
                    const id = crypto.randomUUID();
                    const now = Math.floor(Date.now() / 1000); // Unix timestamp
                    await neonQuery `
              INSERT INTO note (id, org_id, user_id, title, text, created_at)
              VALUES (${id}, ${orgId}, ${userId}, ${input.title}, ${input.text}, ${now})
            `;
                    return {
                        content: [{ type: "text", text: `Note created with ID: ${id}` }],
                    };
                });
                mcpServer.tool("delete_note", "Delete a note by UUID, scoped to your organization and user.", z.object({
                    id: z.string().min(1, "Note ID is required"),
                }), async (input) => {
                    if (!userId)
                        return { content: [{ type: "text", text: "Authentication required" }] };
                    const result = await neonQuery `
              DELETE FROM note
              WHERE id = ${input.id} AND org_id = ${orgId} AND user_id = ${userId}
            `;
                    if (result.rowsAffected && result.rowsAffected === 0) {
                        return { content: [{ type: "text", text: `Note ${input.id} not found` }] };
                    }
                    return {
                        content: [{ type: "text", text: `Note ${input.id} deleted` }],
                    };
                });
                mcpServer.tool("list_company_members", "List all members of your company. Admin-only.", z.object({}), async () => {
                    if (!userId)
                        return { content: [{ type: "text", text: "Authentication required" }] };
                    if (role !== "admin")
                        return { content: [{ type: "text", text: "Forbidden: Admin role required" }] };
                    const members = await neonQuery `
              SELECT u.email, u.name, m.role, m.created_at
              FROM member m
              JOIN "user" u ON m.user_id = u.id
              WHERE m.organization_id = ${orgId}
            `;
                    return {
                        content: [{ type: "text", text: JSON.stringify(members || [], null, 2) }],
                    };
                });
                return mcpServer;
            }, { legacy: "reject" });
            const protectedMcpHandler = requireMcpAuth(auth, (mcpRequest, accessTokenClaims) => mcpHandler.fetch(mcpRequest, {
                authInfo: accessTokenClaims,
            }), { resource: mcpResource });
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
                }
                catch (error) {
                    console.error("Auth error:", error instanceof Error ? error.stack : error);
                    return authErrorResponse();
                }
            }
            if (pathName === "/login") {
                return new Response(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign in to stockroom</title>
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
        // Try sign up first
        let res = await fetch('/api/auth/sign-up/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(authBody)
        });

        // If sign up fails because user exists, try sign in
        if (!res.ok) {
          const signInBody = { email, password };
          if (oauthQuery) signInBody.oauth_query = oauthQuery;
          res = await fetch('/api/auth/sign-in/email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(signInBody)
          });
        }

        const data = await res.json();
        if (res.ok) {
          if (oauthQuery && data.redirect && data.url) {
            window.location.href = new URL(data.url, window.location.origin).href;
          } else if (oauthQuery) {
            throw new Error('Sign-in succeeded, but OAuth could not continue. Please reconnect from your MCP client.');
          } else {
            document.getElementById('status').innerText = 'Sign-in successful. Connect from your MCP client to authorize.';
          }
        } else {
          document.getElementById('status').style.color = '#dc2626';
          document.getElementById('status').innerText = 'Error: ' + (data.message || JSON.stringify(data));
        }
      } catch (err) {
        document.getElementById('status').style.color = '#dc2626';
        document.getElementById('status').innerText = 'Error: ' + err.message;
      }
    });
  </script>
</body>
</html>`, { headers: { "content-type": "text/html" } });
            }
            if (pathName === "/reset-password") {
                return new Response(`<!doctype html>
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
</html>`, { headers: { "content-type": "text/html" } });
            }
            if (pathName === "/consent") {
                return new Response(`<!doctype html>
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
</html>`, { headers: { "content-type": "text/html" } });
            }
            if (pathName === "/") {
                return Response.redirect(new URL("/login", request.url), 302);
            }
            return new Response("Not Found", { status: 404 });
        }
        catch (e) {
            console.error("Unhandled fetch error:", e);
            return new Response(JSON.stringify({ error: "Internal server error" }), {
                status: 500,
                headers: { "content-type": "application/json" },
            });
        }
    }
};
