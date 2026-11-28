import {
  McpServer,
  ResourceTemplate,
  createMcpHandler,
} from "@modelcontextprotocol/server";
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

async function getAllNotes(kv: KVNamespace): Promise<SalesNote[]> {
  const ids = await readIndex(kv);
  const notes: SalesNote[] = [];
  for (const id of ids) {
    const raw = await kv.get(`note:${id}`);
    if (!raw) continue;
    try {
      notes.push(JSON.parse(raw) as SalesNote);
    } catch {
      // Skip malformed entry
    }
  }
  return notes;
}

function formatNoteText(note: SalesNote): string {
  return [
    `Note ID: ${note.id}`,
    `Account: ${note.account}`,
    `Priority: ${note.priority}`,
    `Created At: ${note.createdAt}`,
    `Summary: ${note.summary}`,
    note.followUp ? `Follow-up: ${note.followUp}` : null,
  ]
    .filter(Boolean)
    .join("\n");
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

function createStockroomStep03Server(env: Env): McpServer {
  const server = new McpServer({
    name: "stockroom-notes-step-03",
    version: "0.3.0",
  });

  // 1. RESOURCE TEMPLATE: Expose every saved note as note://{id}
  server.registerResource(
    "account-note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        if (!env.NOTES) return { resources: [] };
        const notes = await getAllNotes(env.NOTES);
        return {
          resources: notes.map((note) => ({
            uri: `note://${note.id}`,
            name: `${note.account} (${note.id})`,
            title: `${note.account} — ${note.priority.toUpperCase()}`,
            description: note.summary.slice(0, 120),
            mimeType: "text/plain",
          })),
        };
      },
    }),
    {
      title: "Stockroom Account Note",
      description:
        "Read-only sales account note stored in Workers KV, attachable by URI (note://{id}).",
      mimeType: "text/plain",
    },
    async (uri, { id }) => {
      const noteId = Array.isArray(id) ? id[0] : id;
      if (!env.NOTES) {
        throw new Error("NOTES KV binding is missing.");
      }
      const raw = await env.NOTES.get(`note:${noteId}`);
      if (!raw) {
        throw new Error(`Note "${noteId}" not found.`);
      }
      const note = JSON.parse(raw) as SalesNote;
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: formatNoteText(note),
          },
        ],
      };
    }
  );

  // 2. PROMPT: Manager template to summarize notes (optionally filtered by priority/tag)
  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize Stockroom Notes",
      description:
        "Prepare a clear weekly summary of sales account notes, follow-ups, and high-priority items.",
      argsSchema: {
        tag: z
          .string()
          .trim()
          .optional()
          .describe(
            "Optional priority or keyword filter (e.g. 'high', 'normal', 'low', or an account name)"
          ),
      },
    },
    ({ tag }) => {
      const filterInstruction = tag
        ? `Focus specifically on notes matching "${tag}" (check priority level or account/summary text).`
        : "Include all saved account notes across distributors and retailers.";

      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                "You are assisting a Stockroom sales manager.",
                filterInstruction,
                "First call `list_notes` (or read attached `note://` resources if provided) to gather the latest saved notes.",
                "Then provide a concise executive summary grouped by:",
                "1. Urgent / High-Priority Accounts",
                "2. Pending Follow-Ups & Deadlines",
                "3. General Account Updates",
              ].join("\n"),
            },
          },
        ],
      };
    }
  );

  // 3. TOOLS: Keep Step 02 notes tools + notify clients when resource list changes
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

      const allNotes = await getAllNotes(env.NOTES);
      const notes = accountFilter
        ? allNotes.filter((n) =>
            n.account.toLowerCase().includes(accountFilter.toLowerCase())
          )
        : allNotes;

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

      // Notify connected clients that the resource list changed
      server.sendResourceListChanged();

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

      // Notify connected clients that the resource list changed
      server.sendResourceListChanged();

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
    const handler = createMcpHandler(() => createStockroomStep03Server(env));
    return handler.fetch(request);
  },
};