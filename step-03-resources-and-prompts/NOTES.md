# Step 03 — Resources & Prompts (Stockroom Notes)

- **Live Endpoint:** `https://learn-mcp-step-03.hamza-stockroom-mcp.workers.dev/mcp`
- **Resource Template:** `note://{id}` (lists and reads saved account notes from Workers KV `NOTES` as `text/plain`)
- **Prompt Template:** `summarize_notes` (supports optional `tag` filter for priority or account summary)
- **Tools & Notifications:** Retains `list_notes`, `get_note`, `create_note`, and `delete_note`, and triggers `sendResourceListChanged()` on note creation or deletion.