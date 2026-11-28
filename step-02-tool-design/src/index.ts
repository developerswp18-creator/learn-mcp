import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { z } from "zod";

interface Env {
  NOTES: KVNamespace;
}

interface SalesNote {
  id: string;
  account: string;
  summary: string;
  followUp?: string;
  priority: "low" | "normal" | "high";
  createdAt: string;
}

const INDEX_KEY = "_index";

async function readIndex(kv: KVNamespace): Promise<string[]> {
  const raw = await kv.get(INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeIndex(kv: KVNamespace, ids: string[]): Promise<void> {
  await kv.put(INDEX_KEY, JSON.stringify(ids));
}

function makeNoteId(account: string): string {
  const slug = account
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 20);
  const shortRand = Math.random().toString(36).slice(2, 6);
  return `${slug || "note"}-${shortRand}`;
}

function createStockroomNotesServer(env: Env): McpServer {
  const server = new McpServer({
    name: "stockroom-notes-step-02",
    version: "0.2.0",
  });

  server.registerTool(
    "list_notes",
    {
      description:
        "List saved sales rep account notes for distributors and retailers. Use this when the user asks to see, browse, or check existing notes.",
      inputSchema: z.object({
        accountFilter: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Optional customer/account name filter (case-insensitive substring match)"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountFilter }) => {
      if (!env.NOTES) {
        return {
          content: [
            {
              type: "text",
              text: "Error: NOTES KV binding is missing. Check wrangler.jsonc for kv_namespaces binding 'NOTES' and redeploy.",
            },
          ],
          isError: true,
        };
      }

      const ids = await readIndex(env.NOTES);
      const notes: SalesNote[] = [];

      for (const id of ids) {
        const raw = await env.NOTES.get(`note:${id}`);
        if (!raw) continue;
        try {
          const note = JSON.parse(raw) as SalesNote;
          if (
            !accountFilter ||
            note.account.toLowerCase().includes(accountFilter.toLowerCase())
          ) {
            notes.push(note);
          }
        } catch {
          // Skip malformed entry
        }
      }

      const summary =
        notes.length === 0
          ? accountFilter
            ? `No notes found matching account "${accountFilter}".`
            : "No account notes saved yet. Use create_note to add one."
          : `Found ${notes.length} note(s):\n` +
            notes
              .map(
                (n) =>
                  `- [${n.id}] ${n.account} (${n.priority}): ${n.summary}${n.followUp ? ` | Follow-up: ${n.followUp}` : ""}`
              )
              .join("\n");

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: { count: notes.length, notes },
      };
    }
  );

  server.registerTool(
    "get_note",
    {
      description:
        "Fetch a single sales account note by its exact note ID. Call list_notes first if you do not already know the note ID.",
      inputSchema: z.object({
        id: z
          .string()
          .trim()
          .min(1, "Note ID cannot be empty")
          .max(80)
          .describe("Exact note ID returned by create_note or list_notes"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      if (!env.NOTES) {
        return {
          content: [
            {
              type: "text",
              text: "Error: NOTES KV binding is not configured. Add KV namespace binding 'NOTES' in wrangler.jsonc.",
            },
          ],
          isError: true,
        };
      }

      const raw = await env.NOTES.get(`note:${id}`);
      if (!raw) {
        return {
          content: [
            {
              type: "text",
              text: `Note "${id}" was not found. Call list_notes to see valid note IDs.`,
            },
          ],
          isError: true,
        };
      }

      const note = JSON.parse(raw) as SalesNote;
      return {
        content: [
          {
            type: "text",
            text: `Note [${note.id}] for ${note.account} (${note.priority}): ${note.summary}${note.followUp ? ` (Follow-up: ${note.followUp})` : ""}`,
          },
        ],
        structuredContent: { note },
      };
    }
  );

  server.registerTool(
    "create_note",
    {
      description:
        "Create and persist a new sales rep account note for a customer, distributor, or retailer in Workers KV. Use this when recording a call, visit, price list request, or follow-up.",
      inputSchema: z.object({
        account: z
          .string()
          .trim()
          .min(1, "Account/customer name is required")
          .max(120)
          .describe("Customer, distributor, or retailer account name (e.g. 'Ali at Karachi Foods')"),
        summary: z
          .string()
          .trim()
          .min(1, "Note summary is required")
          .max(1000)
          .describe("Concise note of what happened or what the customer asked for"),
        followUp: z
          .string()
          .trim()
          .max(300)
          .optional()
          .describe("Optional next step, deadline, or callback date (e.g. 'Send price list on Friday')"),
        priority: z
          .enum(["low", "normal", "high"])
          .default("normal")
          .describe("Urgency of the note: 'low', 'normal', or 'high'"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ account, summary, followUp, priority }) => {
      if (!env.NOTES) {
        return {
          content: [
            {
              type: "text",
              text: "Error: NOTES KV binding is missing. Configure KV binding 'NOTES' before creating notes.",
            },
          ],
          isError: true,
        };
      }

      const id = makeNoteId(account);
      const note: SalesNote = {
        id,
        account,
        summary,
        ...(followUp ? { followUp } : {}),
        priority,
        createdAt: new Date().toISOString(),
      };

      await env.NOTES.put(`note:${id}`, JSON.stringify(note));
      const ids = await readIndex(env.NOTES);
      if (!ids.includes(id)) {
        ids.unshift(id);
        await writeIndex(env.NOTES, ids);
      }

      return {
        content: [
          {
            type: "text",
            text: `Saved note [${note.id}] for ${note.account} (${note.priority}): ${note.summary}`,
          },
        ],
        structuredContent: { note },
      };
    }
  );

  server.registerTool(
    "delete_note",
    {
      description:
        "Permanently delete a saved sales note by ID. Only use this when the user explicitly asks to delete or remove a specific note.",
      inputSchema: z.object({
        id: z
          .string()
          .trim()
          .min(1, "Note ID is required to delete a note")
          .max(80)
          .describe("Exact note ID to delete (from list_notes or create_note)"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      if (!env.NOTES) {
        return {
          content: [
            {
              type: "text",
              text: "Error: NOTES KV binding is missing. Cannot delete note.",
            },
          ],
          isError: true,
        };
      }

      const existing = await env.NOTES.get(`note:${id}`);
      if (!existing) {
        return {
          content: [
            {
              type: "text",
              text: `Cannot delete: note "${id}" does not exist. Call list_notes to verify the ID first.`,
            },
          ],
          isError: true,
        };
      }

      await env.NOTES.delete(`note:${id}`);
      const ids = await readIndex(env.NOTES);
      await writeIndex(
        env.NOTES,
        ids.filter((item) => item !== id)
      );

      return {
        content: [
          {
            type: "text",
            text: `Deleted note "${id}".`,
          },
        ],
        structuredContent: { deletedId: id, deleted: true },
      };
    }
  );

  return server;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const handler = createMcpHandler(() => createStockroomNotesServer(env));
    return handler.fetch(request);
  },
};