# Step 01 Notes — Hello World MCP Server (Stockroom)

- **Live MCP URL:** https://learn-mcp-step-01.hamza-stockroom-mcp.workers.dev/mcp
- **Subdomain:** `hamza-stockroom-mcp.workers.dev`
- **Tools Implemented:** `greet` and `get_time` (stateless `createMcpHandler` on Cloudflare Workers)
- **What Worked:**
  - Local `wrangler dev` and MCP Inspector testing succeeded.
  - Registered `workers.dev` subdomain and deployed to Cloudflare Workers via `npx wrangler deploy`.
  - Connected live `/mcp` endpoint in MCP Inspector (`learn-mcp-step-01`) and verified `greet` tool response (`403ms`, `OK`).
- **Issues & Fixes:**
  - `@cloudflare/vitest-pool-workers` had `compatibility_date` and runtime errors with Vitest 5 / Node 26, so deployment and live testing were completed directly.
  - Claude Free account did not show custom connectors in Settings; live endpoint verified via MCP Inspector.