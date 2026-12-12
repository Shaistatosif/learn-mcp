import { createMcpHandler } from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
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

// Type definition for Cloudflare KV Namespace
interface KVNamespace {
  get(key: string, type: "json"): Promise<any>;
  get(key: string, type: "text"): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { key?: string; limit?: number }): Promise<{
    keys: Array<{ name: string; value?: { string?: string } }>;
  }>;
}

// Access environment variable in Cloudflare Worker context
const getKvBinding = (): KVNamespace | null => {
  try {
    return (globalThis as any).env?.NOTES || null;
  } catch {
    return null;
  }
};

/**
 * Stockroom step 02: notes toolset with Workers KV.
 *
 * createMcpHandler is created once at module level — it holds no request data.
 * For every incoming request it calls createServer(), which builds a fresh
 * McpServer and registers the tools. A fresh server per request means nothing
 * leaks between users: exactly what a stateless Worker needs.
 *
 * Notes are stored in Workers KV (NOTES namespace), NOT in the Worker's memory.
 * This is critical: after deploying, the Worker's module-level Map would be empty
 * for all requests. KV is a key-value store that every Worker copy can read,
 * making data survive across requests and regions. KV is eventually consistent
 * (changes can take up to a minute to reach other regions), which is fine for notes.
 */
const handler = createMcpHandler(async () => {
  const NOTES_KV = getKvBinding();
  const server = new McpServer({
    name: "stockroom-notes",
    version: "2.0.0",
  });

  // LIST_NOTES: read-only, returns summaries of notes
  server.registerTool(
    "list_notes",
    {
      title: "List Notes",
      description:
        "List your notes. Use when you want to see a summary of all your notes. Returns a page of note summaries with IDs and titles. Use the limit argument to control how many notes to return (max 50).",
      inputSchema: listNotesSchema,
    },
    async (input: ListNotesInput) => {
      const limit = input.limit ?? 20;
      const clampedLimit = Math.min(Math.max(limit, 1), 50);

      if (!NOTES_KV) {
        return {
          content: [
            {
              type: "text",
              text:
                "Notes not configured: NOTES KV namespace is not bound. Ask an admin to set up the WRANGLER_BINDING_NOTES binding.",
            },
          ],
        };
      }

      try {
        const records = await NOTES_KV.list({
          key: "",
          limit: clampedLimit,
        });

        const notes = records.keys
          .map((k: { name: string; value?: { string?: string } }) => {
            try {
              const value = JSON.parse(k.value?.string || "{}") as {
                id: string;
                title: string;
                createdAt: string;
              };
              return {
                id: k.name,
                title: value.title || "Untitled note",
                createdAt: value.createdAt || "",
              };
            } catch {
              return {
                id: k.name,
                title: "Untitled note",
                createdAt: "",
              };
            }
          })
          .sort((a: { createdAt: string }, b: { createdAt: string }) =>
            b.createdAt > a.createdAt ? 1 : -1,
          );

        const summaries = notes.map((n: { id: string; title: string }) => ({
          id: n.id,
          title: n.title,
        }));

        return {
          content: [
            {
              type: "text",
              text: `Found ${summaries.length} note${summaries.length !== 1 ? "s" : ""}.`,
            },
            {
              type: "text",
              text: JSON.stringify(summaries, null, 2),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error listing notes: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    },
  );

  // GET_NOTE: read-only, returns full note
  server.registerTool(
    "get_note",
    {
      title: "Get Note",
      description:
        "Get a single note by its UUID. Use when you want to read the full text of a specific note. Provides the note's title, text content, creation date, and ID.",
      inputSchema: getNoteSchema,
    },
    async (input: GetNoteInput) => {
      if (!NOTES_KV) {
        return {
          content: [
            {
              type: "text",
              text:
                "Notes not configured: NOTES KV namespace is not bound. Ask an admin to set up the WRANGLER_BINDING_NOTES binding.",
            },
          ],
        };
      }

      try {
        const record = (await NOTES_KV.get(input.id, "json")) as {
          id?: string;
          title?: string;
          text?: string;
          createdAt?: string;
        } | null;

        if (!record || !record.id) {
          return {
            content: [
              {
                type: "text",
                text: `No note found with ID: ${input.id}. Use list_notes to find the right note ID.`,
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `Note: ${record.title}\n\nCreated at: ${record.createdAt || "unknown"}\n\n${record.text}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting note: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    },
  );

  // CREATE_NOTE: not read-only, creates a new note
  server.registerTool(
    "create_note",
    {
      title: "Create Note",
      description:
        "Create a new note with a title and text content. Use when the user wants to save a new note. Returns the created note's UUID, title, and creation timestamp.",
      inputSchema: createNoteSchema,
    },
    async (input: CreateNoteInput) => {
      if (!NOTES_KV) {
        return {
          content: [
            {
              type: "text",
              text:
                "Notes not configured: NOTES KV namespace is not bound. Ask an admin to set up the WRANGLER_BINDING_NOTES binding.",
            },
          ],
        };
      }

      try {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();

        const note = {
          id,
          title: input.title,
          text: input.text,
          createdAt: now,
        };

        await NOTES_KV.put(id, JSON.stringify(note));

        return {
          content: [
            {
              type: "text",
              text: `Note created successfully!\n\nTitle: ${input.title}\nNote ID: ${id}\nCreated at: ${new Date(now).toLocaleString()}`,
            },
            {
              type: "text",
              text: JSON.stringify(note, null, 2),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error creating note: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    },
  );

  // DELETE_NOTE: destructive, deletes a note
  server.registerTool(
    "delete_note",
    {
      title: "Delete Note",
      description:
        "Delete a note by its UUID. This action cannot be undone. Use when the user wants to remove a note permanently. The host may show a confirmation prompt before calling this tool because it has the destructiveHint set.",
      inputSchema: deleteNoteSchema,
    },
    async (input: DeleteNoteInput) => {
      if (!NOTES_KV) {
        return {
          content: [
            {
              type: "text",
              text:
                "Notes not configured: NOTES KV namespace is not bound. Ask an admin to set up the WRANGLER_BINDING_NOTES binding.",
            },
          ],
        };
      }

      try {
        const id = input.id;
        const exists = (await NOTES_KV.get(id, "json")) as {
          id?: string;
          title?: string;
        } | null;

        if (!exists || !exists.id) {
          return {
            content: [
              {
                type: "text",
                text: `No note found with ID: ${id}. Nothing to delete.`,
              },
            ],
          };
        }

        await NOTES_KV.delete(id);

        return {
          content: [
            {
              type: "text",
              text: `Note "${exists.title}" (ID: ${id}) has been deleted. This action cannot be undone.`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error deleting note: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    },
  );

  // RESOURCES: publish each note as a resource with note://{id} template
  server.resource(
    "note",
    new z.ZodString(),
    {
      uriTemplate: "note://{id}",
      name: "Note",
      description: "A single note by ID",
      mimeType: "text/plain",
    },
    async (uri, { id }) => {
      const NOTES_KV = getKvBinding();
      if (!NOTES_KV) {
        return {
          contents: [{
            uri: `note://${id}`,
            mimeType: "text/plain",
            text: "Notes not configured: NOTES KV namespace is not bound.",
          }],
        };
      }
      try {
        const value = await NOTES_KV.get(id, "text");
        if (!value) {
          return {
            contents: [{
              uri: `note://${id}`,
              mimeType: "text/plain",
              text: `No note found with ID: ${id}`,
            }],
          };
        }
        return {
          contents: [{
            uri: `note://${id}`,
            mimeType: "text/plain",
            text: value,
          }],
        };
      } catch {
        return {
          contents: [{
            uri: `note://${id}`,
            mimeType: "text/plain",
            text: `Error reading note: ${id}`,
          }],
        };
      }
    }
  );

  // PROMPTS: summarize notes (optionally filter by tag)
  server.prompt(
    "summarize_notes",
    "Summarize your notes (optionally filter by tag)",
    { tag: z.string().optional() },
    async ({ tag }) => {
      const NOTES_KV = getKvBinding();
      if (!NOTES_KV) {
        return {
          messages: [{
            role: "user",
            content: {
              type: "text",
              text: "Notes not configured. Cannot generate summary.",
            },
          }],
        };
      }
      try {
        const keys = await NOTES_KV.list({ key: "", limit: 50 });
        const noteIds = keys.keys;

        // Read note texts
        const notesPrompts = await Promise.all(noteIds.map(async (k: { name: string }) => {
          const text = await NOTES_KV.get(k.name, "text") || "";
          return {
            id: k.name,
            title: text.slice(0, 30) + (text.length > 30 ? "..." : ""),
            text,
          };
        }));

        // Build a summary prompt
        const notesText = notesPrompts.map(n => `- Note ${n.id}: ${n.text}`).join("\n");

        return {
          messages: [{
            role: "user",
            content: {
              type: "text",
              text: `Please summarize these notes${tag ? `\n\nTag filter: ${tag}` : ""}:\n${notesText || "No notes found"}`,
            },
          }],
        };
      } catch (error) {
        return {
          messages: [{
            role: "user",
            content: {
              type: "text",
              text: `Error generating summary: ${error instanceof Error ? error.message : String(error)}`,
            },
          }],
        };
      }
    }
  );

  return server;
});

export default handler;