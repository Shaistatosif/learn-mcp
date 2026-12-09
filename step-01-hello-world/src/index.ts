import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createServer() {
  const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

  server.registerTool(
    "greet",
    {
      description: "Greet a person by name. Use when the user asks to say hello to someone.",
      inputSchema: { name: z.string().min(1) },
    },
    async ({ name }) => ({
      content: [{ type: "text", text: `Hello, ${name}! Welcome to Stockroom.` }],
    }),
  );

  server.registerTool(
    "get_time",
    {
      description:
        "Get the current date and time. Use when the user asks what time it is. Optional IANA timezone such as Asia/Karachi.",
      inputSchema: { timezone: z.string().optional() },
    },
    async ({ timezone }) => {
      try {
        const text = new Date().toLocaleString("en-GB", {
          timeZone: timezone ?? "UTC",
          dateStyle: "full",
          timeStyle: "long",
        });
        return { content: [{ type: "text", text }] };
      } catch {
        return {
          isError: true,
          content: [{ type: "text", text: `Unknown timezone: ${timezone}` }],
        };
      }
    },
  );

  return server;
}

const handler = createMcpHandler(createServer);

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;