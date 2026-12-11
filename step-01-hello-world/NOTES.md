https://learn-mcp-step-01.shaista-mcp.workers.dev/mcp

## How to run / test / deploy
npm install
npm test          # vitest (passes)
npx tsc --noEmit  # typecheck (passes)
npm run deploy    # wrangler deploy

## Practice question answers
1 B  2 D  3 A  4 C  5 A  6 C  7 B  8 D  9 B  10 C  11 D  12 C  13 A  14 A  15 D

## Reflection
- Learned: stateless MCP server with createMcpHandler, SDK v2 registerTool, per-request fresh McpServer
- Hard: wrangler dev crashes on Windows (workerd stack overflow), _meta envelope format for 2026-07-28 spec
- Next: Step 02 - tool design with Zod schemas, Workers KV for notes