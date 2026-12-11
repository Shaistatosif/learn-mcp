import { createMcpHandler } from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";
import { greetSchema, getTimeSchema } from "./tools";

/**
 * Stockroom step 01: a minimal remote MCP server with two tools.
 *
 * createMcpHandler is created once at module level — it holds no request data.
 * For every incoming request it calls createServer(), which builds a fresh
 * McpServer and registers the tools. A fresh server per request means nothing
 * leaks between users: exactly what a stateless Worker needs.
 */
const handler = createMcpHandler(async () => {
    const server = new McpServer({
      name: "stockroom-hello-world",
      version: "1.0.0",
    });

    server.registerTool(
      "greet",
      {
        title: "Greeting",
        description: "Returns a friendly greeting. Use this tool when the user wants to be greeted by name.",
        inputSchema: greetSchema,
      },
      async (input: { name: string }) => {
        return {
          content: [{ type: "text", text: `Hello, ${input.name}! Welcome to Stockroom.` }],
        };
      },
    );

    server.registerTool(
      "get_time",
      {
        title: "Get Time",
        description: "Returns the current time, optionally in a given IANA timezone (e.g. Asia/Karachi, America/New_York). Defaults to UTC.",
        inputSchema: getTimeSchema,
      },
      async (input: { timezone?: string }) => {
        const tz = input.timezone ?? "UTC";
        try {
          const now = new Date().toLocaleString("en-US", { timeZone: tz });
          return {
            content: [{ type: "text", text: `Current time in ${tz}: ${now}` }],
          };
        } catch {
          return {
            content: [{ type: "text", text: `Unknown timezone: ${tz}` }],
          };
        }
      },
    );

    return server;
});

export default handler;