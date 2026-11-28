import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "0.1.0",
  });

  server.registerTool(
    "greet",
    {
      description: "Return a friendly greeting for the given name.",
      inputSchema: {
        name: z.string().min(1).describe("The name of the person to greet"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => ({
      content: [
        {
          type: "text",
          text: `Assalam-o-Alaikum, ${name}! Welcome to Stockroom's MCP server.`,
        },
      ],
    }),
  );

  server.registerTool(
    "get_time",
    {
      description:
        "Return the current date and time, optionally formatted for a specific IANA timezone (e.g., Asia/Karachi, UTC, America/New_York).",
      inputSchema: {
        timezone: z
          .string()
          .optional()
          .describe("Optional IANA timezone name, defaults to UTC if omitted"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ timezone }) => {
      const tz = timezone?.trim() || "UTC";
      try {
        const formatted = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          dateStyle: "full",
          timeStyle: "long",
        }).format(new Date());

        return {
          content: [
            {
              type: "text",
              text: `Current time (${tz}): ${formatted}`,
            },
          ],
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone: "${tz}". Try values like "UTC", "Asia/Karachi", or "America/New_York".`,
            },
          ],
        };
      }
    },
  );

  return server;
}

const mcpHandler = createMcpHandler(createServer);

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> | Response {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") {
      return mcpHandler(request, env, ctx);
    }
    return new Response("Not found. MCP endpoint is at /mcp", { status: 404 });
  },
} satisfies ExportedHandler<Env>;