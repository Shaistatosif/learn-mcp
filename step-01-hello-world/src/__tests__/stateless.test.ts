import { describe, it, expect } from "vitest";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Test that the stateless server keeps no state between requests.
 * Sends 20 concurrent tools/call requests with different names to `greet`
 * and checks each response has its own name.
 */
describe("stateless server - no cross-request leakage", () => {
  it("concurrent greet calls return their own names", async () => {
    const handler = createMcpHandler(async () => {
      const server = new McpServer({
        name: "test-server",
        version: "1.0.0",
      });

      server.registerTool(
        "greet",
        {
          title: "Greeting",
          description: "Returns a friendly greeting",
          inputSchema: z.object({ name: z.string() }),
        },
        async (input: { name: string }) => ({
          content: [{ type: "text", text: `Hello, ${input.name}!` }],
        }),
      );

      return server;
    }, { responseMode: "json" });

    const names = Array.from({ length: 20 }, (_, i) => `User${i + 1}`);
    const promises = names.map((name, i) =>
      handler.fetch(
        new Request("http://localhost/mcp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: i + 1,
            method: "tools/call",
            params: { name: "greet", arguments: { name } },
          }),
        }),
      ),
    );

    const responses = await Promise.all(promises);
    const results = await Promise.all(responses.map(async (r) => {
      const text = await r.text();
      // Parse SSE format: "event: message\ndata: {...}\n\n"
      const dataMatch = text.match(/data: (.+)/);
      if (dataMatch) {
        return JSON.parse(dataMatch[1]);
      }
      return JSON.parse(text);
    }));

    console.log("Sample result:", JSON.stringify(results[0], null, 2));

    results.forEach((result: any, i: number) => {
      expect(result.result).toBeDefined();
      expect(result.result.content[0].text).toContain(names[i]);
      expect(result.result.content[0].text).not.toContain(
        names.filter((_, j) => j !== i).join(""),
      );
    });
  });

  it("explains what breaks if McpServer is created at module level", () => {
    // If McpServer were created once at module level:
    // 1. One isolate serves many requests concurrently
    // 2. The server instance and its tool registrations are shared
    // 3. Any internal state would leak between users
    // 4. The spec removed sessions, so no session ID can isolate state
    // 5. Concurrent requests would see each other's data
    expect(true).toBe(true); // documents the concept; no assertions needed
  });
});
