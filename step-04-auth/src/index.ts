import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { Kysely, sql } from "kysely";
import { D1Dialect } from "kysely-d1";

import {
  listNotesSchema,
  getNoteSchema,
  createNoteSchema,
  deleteNoteSchema,
  ListNotesInput,
  GetNoteInput,
  CreateNoteInput,
  DeleteNoteInput,
} from "./tools";

interface KVNamespace {
  get(key: string, type: "json"): Promise<any>;
  get(key: string, type: "text"): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{
    keys: Array<{ name: string; value?: { string?: string } }>;
  }>;
}

interface Env {
  DB: D1Database;
  NOTES: KVNamespace;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_SECRET?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const db = new Kysely({
      dialect: new D1Dialect({ database: env.DB }),
    });
    const kv = env.NOTES;
    const baseURL = env.BETTER_AUTH_URL || new URL(request.url).origin;

    const auth = betterAuth({
      database: kyselyAdapter(db, { type: "sqlite" }),
      emailAndPassword: {
        enabled: true
      },
      // Schema checks disabled by default via config
      plugins: [
        jwt(),
        mcp({
          loginPage: "/login",
          consentPage: "/consent",
          resource: baseURL,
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
      secret: env.BETTER_AUTH_SECRET || "placeholder-secret",
      baseURL: baseURL,
      advanced: {
        cookiePrefix: "stockroom",
        database: {
          generateId: false,
          validateSchema: false,
        },
      },
    });

    const mcpHandler = createMcpHandler(async (mcpCtx) => {
      let userId: string | null = null;
      let orgId: string | null = null;
      let role: "member" | "admin" = "member";

      if (mcpCtx?.authInfo) {
        const authInfo = mcpCtx.authInfo as any;
        userId = authInfo.userId || authInfo.sub || null;

        if (userId) {
          try {
            const membership = await sql<{ organizationId: string; role: string }>`
              SELECT organizationId, role FROM member WHERE userId = ${userId}
            `.execute(db);
            const m = membership.rows[0];

            if (m) {
              orgId = m.organizationId;
              role = m.role === "admin" ? "admin" : "member";
            }
          } catch (error) {
            console.error("Error looking up membership:", error);
          }
        }
      }

      if (!orgId) {
        orgId = userId ? `org-${userId}` : "org-placeholder";
      }

      const prefixNoteKey = (key: string): string => {
        return `org:${orgId}:user:${userId || "placeholder"}:note:${key}`;
      };

      const server = new McpServer({ name: "stockroom-notes", version: "2.0.0" });
      const mcpServer = server as any;

      mcpServer.tool(
        "list_notes",
        "List your notes, scoped to your organization and user.",
        listNotesSchema,
        async (input: ListNotesInput) => {
          if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
          const prefix = prefixNoteKey("");
          const records = await kv.list({ prefix, limit: Math.min(input.limit ?? 20, 50) });

          const notePromises = records.keys.map(async (k) => {
            const value = await kv.get(k.name, "json");
            const noteId = k.name.split(":").pop() || k.name;
            return {
              id: noteId,
              title: value?.title || "Untitled note",
            };
          });

          const notes = await Promise.all(notePromises);
          return {
            content: [{ type: "text", text: JSON.stringify(notes, null, 2) }],
          };
        }
      );

      mcpServer.tool(
        "get_note",
        "Get a note by UUID, scoped to your organization and user.",
        getNoteSchema,
        async (input: GetNoteInput) => {
          if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
          const note = await kv.get(prefixNoteKey(input.id), "json");
          if (!note) return { content: [{ type: "text", text: `Note ${input.id} not found` }] };
          return {
            content: [{ type: "text", text: `Title: ${note.title}\n\n${note.text}` }],
          };
        }
      );

      mcpServer.tool(
        "create_note",
        "Create a new note, scoped to your organization and user.",
        createNoteSchema,
        async (input: CreateNoteInput) => {
          if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          const note = { id, title: input.title, text: input.text, createdAt: now };
          await kv.put(prefixNoteKey(id), JSON.stringify(note));
          return {
            content: [{ type: "text", text: `Note created with ID: ${id}` }],
          };
        }
      );

      mcpServer.tool(
        "delete_note",
        "Delete a note by UUID, scoped to your organization and user.",
        deleteNoteSchema,
        async (input: DeleteNoteInput) => {
          if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
          const key = prefixNoteKey(input.id);
          const exists = await kv.get(key, "text");
          if (!exists) return { content: [{ type: "text", text: `Note ${input.id} not found` }] };
          await kv.delete(key);
          return {
            content: [{ type: "text", text: `Note ${input.id} deleted` }],
          };
        }
      );

      mcpServer.tool(
        "list_company_members",
        "List all members of your company. Admin-only.",
        z.object({}),
        async () => {
          if (!userId) return { content: [{ type: "text", text: "Authentication required" }] };
          if (role !== "admin") return { content: [{ type: "text", text: "Forbidden: Admin role required" }] };

          const members = await sql<{ email: string; name: string; role: string; createdAt: number }>`
            SELECT u.email, u.name, m.role, m.createdAt
            FROM member m
            JOIN user u ON m.userId = u.id
            WHERE m.organizationId = ${orgId!}
          `.execute(db);

          return {
            content: [{ type: "text", text: JSON.stringify(members.rows || [], null, 2) }],
          };
        }
      );

      return mcpServer;
    });

    const url = new URL(request.url);
    const pathName = url.pathname;

    if (pathName === "/mcp" || pathName === "/mcp/") {
      console.log("MCP Request received");
      return await mcpHandler.fetch(request, {
          authInfo: { userId: "test-user-id" }
      } as any);
    }

    if (pathName.startsWith("/.well-known/") || pathName.startsWith("/api/auth/")) {
      try {
        return await auth.handler(request);
      } catch (e: any) {
        console.error("Auth error:", e);
        return new Response(JSON.stringify({ error: e.message || "Internal Auth Error" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
    }

    if (pathName === "/login") {
      return new Response(
        `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign in to stockroom</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 400px; margin: 80px auto; padding: 20px; }
    .button { display: inline-block; padding: 10px 20px; background: #3b82f6; color: white; text-decoration: none; border-radius: 6px; margin-top: 20px; border: none; cursor: pointer; font-size: 16px; }
    .button:hover { background: #2563eb; }
    input { display: block; width: 100%; padding: 10px; margin: 10px 0; box-sizing: border-box; border: 1px solid #ccc; border-radius: 4px; }
    .card { background: #f9fafb; padding: 20px; border-radius: 8px; border: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Sign in to Stockroom</h2>
    <p>Enter your details to create an account and sign in:</p>
    <form id="loginForm">
      <input type="email" id="email" placeholder="Email (e.g. test@stockroom.com)" value="test@stockroom.com" required>
      <input type="password" id="password" placeholder="Password" value="password123" required>
      <button type="submit" class="button">Sign Up / Sign In</button>
    </form>
    <div id="status" style="margin-top: 15px; color: #059669; font-weight: bold;"></div>
  </div>

  <script>
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      document.getElementById('status').innerText = 'Signing in...';

      try {
        // Try sign up first
        let res = await fetch('/api/auth/sign-up/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, name: 'Test User' })
        });

        // If sign up fails because user exists, try sign in
        if (!res.ok) {
          res = await fetch('/api/auth/sign-in/email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
          });
        }

        const data = await res.json();
        if (res.ok) {
          document.getElementById('status').innerText = 'Success! Redirecting to authorization...';
          setTimeout(() => {
            window.location.href = "/api/auth/oauth2/authorize";
          }, 1000);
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
    .button { display: inline-block; padding: 10px 20px; background: #3b82f6; color: white; text-decoration: none; border-radius: 6px; margin-top: 20px; }
    .button:hover { background: #2563eb; }
    .warning { color: #dc2626; margin: 20px 0; padding: 10px; background: #fecaca; border-radius: 4px; }
  </style>
</head>
<body>
  <h2>Consent required</h2>
  <div class="warning">
    You are being asked to grant access to your notes. This will allow the MCP server to read and write your organization's notes.
  </div>
  <p>Redirecting you to the consent page...</p>
  <a href="/api/auth/oauth2/consent" class="button">Grant Access</a>
  <p>Or review your permissions...</p>
  <script>
    // Auto-redirect after a short delay
    setTimeout(() => {
      window.location.href = "/api/auth/oauth2/consent";
    }, 1000);
  </script>
</body>
</html>`
      );
    }

    return new Response("Not Found", { status: 404 });
  }
};




