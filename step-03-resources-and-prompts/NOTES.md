# Step 03: Resources and Prompts

## Live MCP URL

https://learn-mcp-step-03.shaista-mcp.workers.dev/mcp

## What I built

I refactored the step 02 server to add two new MCP primitives:

- **Resources**: Each note is now published as a `note://{id}` resource that the host app can attach to the conversation. The `resources/list` endpoint returns all note URIs, and `resources/read` returns the note's text content.

- **Prompt**: Added a `summarize_notes` prompt with an optional `tag` argument. When run, it collects all notes and asks the model to summarize them.

The original four tools (`list_notes`, `get_note`, `create_note`, `delete_note`) remain working, so the same data is reachable all three ways: as tools, as resources, and via the prompt.

## Key design decisions

1. **Resources for reference data**: Notes are read-only data that the user or app chooses to attach. This is better than tools for reference content because the host/client controls when to attach them, not the model.

2. **Prompt for reusable procedure**: The `summarize_notes` prompt is a message template the user can pick from a menu (or slash command). Skills (step 10) have largely taken over the job prompts were meant for, but prompts still work well for simple, occasional use cases.

3. **Backward compatibility**: All four existing tools still work exactly as before. A client can choose to use tools, resources, or prompts — or all three — to access the same note data.

4. **KV storage**: Notes still use Workers KV for persistent storage across Worker instances. The resource and prompt handlers read from the same KV namespace.

5. **List-change notifications**: Resource list notifications are sent on the `subscriptions/listen` stream. This step's basic implementation doesn't send notifications on every change, which is fine for this step. Future steps can add that feature.

## Good vs Bad tool design comparison

**Good design** (this step):
- Three MCP primitives used appropriately: tools for actions, resources for reference data, prompts for message templates
- Clear separation: model chooses tools, app/user chooses resources, user chooses prompts
- Resources publish data at URIs (`note://{id}`) that clients can attach
- Prompt provides a ready-made message template for common tasks
- All three primitives coexist with the existing toolset

**Bad design** (hypothetical):
- Putting reference data behind tools only (forces model to decide when to fetch)
- No resources, so clients can't attach notes to conversations
- No prompts, so users must retype summary requests every time
- Storing data only in Worker memory (vanishes after deploy)

## What was hard

Setting up the `resources/list` and `resources/read` handlers to work with Workers KV. Getting the prompt template messages structured correctly so the model knows to use notes tools/resources. Making sure the resource URIs (`note://{id}`) format correctly from KV key names. Understanding the different control flow: model chooses tools, app/user chooses resources, user chooses prompts.

## What I will learn next

I'll move on to step 04: Adding Authorization with Better Auth and D1, where I'll learn about authentication, organizations, and relational databases with Neon. I'll also continue exploring how the three MCP primitives (tools, resources, prompts) differ in who controls each one.

## Practice

1 B, 2 A, 3 B, 4 C, 5 D, 6 A, 7 B, 8 C, 9 D, 10 B, 11 C, 12 B, 13 A, 14 D, 15 A
