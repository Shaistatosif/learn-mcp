# Step 02: Designing Good Tools

## Live MCP URL

https://learn-mcp-step-02.shaista-mcp.workers.dev/mcp

## What I built

I refactored the step 01 server into a "notes" toolset with four tools:
- `list_notes` - List summaries of all notes (read-only, with `readOnlyHint: true`)
- `get_note` - Retrieve a specific note by UUID (read-only, with `readOnlyHint: true`)
- `create_note` - Create a new note with title and text (not read-only)
- `delete_note` - Permanently delete a note (destructive, with `destructiveHint: true`)

## Key design decisions

1. **Workers KV for storage**: Notes are stored in Workers KV namespace, NOT in the Worker's memory. This is critical because after deploying, the Worker's module-level Map would be empty for all requests. KV is a key-value store that every Worker copy can read, making data survive across requests and regions. KV is eventually consistent (changes can take up to a minute to reach other regions), which is fine for notes.

2. **Precise input schemas**: Each tool uses a Zod 4 schema for input validation, with required fields, string limits, and UUID format validation. This prevents bad calls before the handler runs.

3. **Structured output**: Each tool returns structured content alongside a short human-readable text summary. The model reads the structured JSON, and the UI can parse it too.

4. **Tool annotations**:
   - `list_notes` and `get_note` have `readOnlyHint: true` — hosts can show these without confirmation
   - `delete_note` has `destructiveHint: true` — hosts can ask for confirmation before calling it

5. **UUID-based IDs**: Notes use UUID v4 format for IDs, with Zod validation to ensure valid format.

## Good vs Bad tool design comparison

**Good design** (this step):
- Clear, descriptive names: `list_notes`, `get_note`, `create_note`, `delete_note`
- Names match user language: users say "list my notes", "get my note", "create a note", "delete this note"
- Descriptions explicitly state when to use each tool
- Input schemas constrain what the model can send (enums, required fields, format validation)
- Annotations help hosts make safe permission choices
- Errors are structured and recoverable

**Bad design** (hypothetical):
- Vague name like `manage_notes` with an `action` parameter
- Free-text `sort` parameter that the model might send invalid values for
- No annotations, so hosts can't distinguish read vs write tools
- Returning only text without structured JSON, making it hard for widgets to parse
- Storing data in Worker memory, which vanishes after deploy
- Opaque error messages like "ERR_404" that models can't act on

## What was hard

Setting up the Workers KV binding in wrangler.jsonc and ensuring the KV namespace was properly typed. The eventual consistency model of KV was also a new concept — notes written in one region may take up to a minute to appear in another. Getting the Zod schemas right so they infer correct TypeScript types was also important.

## What I will learn next

I'll move on to step 03: Resources and Prompts, where I'll learn about the other two MCP primitives (resources and prompts) and how they differ from tools. I'll also continue building out the Stockroom sales assistant with Better Auth, D1, and Neon integration.