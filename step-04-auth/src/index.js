import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { Kysely } from "kysely";
import { D1Dialect } from "kysely-d1";
import { listNotesSchema, getNoteSchema, createNoteSchema, deleteNoteSchema, } from "./tools";
export default {
    async fetch(request, env, ctx) {
        const db = new Kysely({
            dialect: new D1Dialect({ database: env.DB }),
        });
        const kv = env.NOTES;
        const baseURL = env.BETTER_AUTH_URL || new URL(request.url).origin;
        const auth = betterAuth({
            database: kyselyAdapter(db, {
                provider: "sqlite",
            }),
            plugins: [
                jwt(),
                mcp({
                    loginPage: "/login",
                    consentPage: "/consent",
                    resource: baseURL,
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
            },
        });
        const mcpHandler = createMcpHandler(async (mcpCtx) => {
            let userId = null;
            let orgId = null;
            let role = "member";
            if (mcpCtx?.authInfo) {
                const authInfo = mcpCtx.authInfo;
                userId = authInfo.userId || authInfo.sub || null;
                if (userId && db) {
                    try {
                        const membership = await db
                            .prepare(`SELECT organizationId, role FROM member WHERE userId = ?`)
                            .bind(userId)
                            .first();
                        if (membership) {
                            orgId = membership.organizationId;
                            role = membership.role === "admin" ? "admin" : "member";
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
            const prefixNoteKey = (key) => {
                return `org:${orgId}:user:${userId || "placeholder"}:note:${key}`;
            };
            const server = new McpServer({ name: "stockroom-notes", version: "2.0.0" });
            const mcpServer = server;
            mcpServer.tool("list_notes", "List your notes, scoped to your organization and user.", listNotesSchema, async (input) => {
                if (!userId)
                    return { content: [{ type: "text", text: "Authentication required" }] };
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
            });
            mcpServer.tool("get_note", "Get a note by UUID, scoped to your organization and user.", getNoteSchema, async (input) => {
                if (!userId)
                    return { content: [{ type: "text", text: "Authentication required" }] };
                const note = await kv.get(prefixNoteKey(input.id), "json");
                if (!note)
                    return { content: [{ type: "text", text: `Note ${input.id} not found` }] };
                return {
                    content: [{ type: "text", text: `Title: ${note.title}\n\n${note.text}` }],
                };
            });
            mcpServer.tool("create_note", "Create a new note, scoped to your organization and user.", createNoteSchema, async (input) => {
                if (!userId)
                    return { content: [{ type: "text", text: "Authentication required" }] };
                const id = crypto.randomUUID();
                const now = new Date().toISOString();
                const note = { id, title: input.title, text: input.text, createdAt: now };
                await kv.put(prefixNoteKey(id), JSON.stringify(note));
                return {
                    content: [{ type: "text", text: `Note created with ID: ${id}` }],
                };
            });
            mcpServer.tool("delete_note", "Delete a note by UUID, scoped to your organization and user.", deleteNoteSchema, async (input) => {
                if (!userId)
                    return { content: [{ type: "text", text: "Authentication required" }] };
                const key = prefixNoteKey(input.id);
                const exists = await kv.get(key, "text");
                if (!exists)
                    return { content: [{ type: "text", text: `Note ${input.id} not found` }] };
                await kv.delete(key);
                return {
                    content: [{ type: "text", text: `Note ${input.id} deleted` }],
                };
            });
            mcpServer.tool("list_company_members", "List all members of your company. Admin-only.", z.object({}), async () => {
                if (!userId)
                    return { content: [{ type: "text", text: "Authentication required" }] };
                if (role !== "admin")
                    return { content: [{ type: "text", text: "Forbidden: Admin role required" }] };
                const members = await db
                    .selectFrom("member as m")
                    .innerJoin("user as u", "m.userId", "u.id")
                    .select(["u.email", "u.name", "m.role", "m.createdAt"])
                    .where("m.organizationId", "=", orgId)
                    .execute();
                return {
                    content: [{ type: "text", text: JSON.stringify(members || [], null, 2) }],
                };
            });
            return mcpServer;
        });
        const url = new URL(request.url);
        const pathName = url.pathname;
        if (pathName === "/mcp" || pathName === "/mcp/") {
            return requireMcpAuth(auth, async (req, accessTokenClaims) => {
                return mcpHandler.fetch(req, {
                    authInfo: { userId: accessTokenClaims.sub }
                });
            })(request);
        }
        if (pathName.startsWith("/.well-known/") || pathName.startsWith("/api/auth/")) {
            try {
                return await auth.handler(request);
            }
            catch (e) {
                return new Response(JSON.stringify({ error: e.message, stack: e.stack }), {
                    status: 500,
                    headers: { "content-type": "application/json" },
                });
            }
        }
        return new Response("Not Found", { status: 404 });
    }
};
