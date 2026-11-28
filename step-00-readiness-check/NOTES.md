# Step 00 Readiness Notes

## Tool Versions
- `node`: v26.13.0
- `npm`: 11.20.0
- `git`: 2.56.0.windows.4
- `npx wrangler`: 4.168.0

## Readiness Checks

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Yes | Forked `panaversity/learn-mcp` to my GitHub account, cloned it locally, and reviewed diff/commit/tag/push workflow. |
| 2. The terminal | Yes | Checked tool versions in PowerShell, updated execution policy for scripts, and tested environment variables (`STOCKROOM_ENV`). |
| 3. Reading TypeScript | Yes | Reviewed Zod validation (`safeParse`, positive integer check), `async`/`await` with `fetch`, and error responses. |
| 4. HTTP, JSON and APIs | Yes | Reviewed HTTP request/response structure, headers, JSON fields, and status codes (`200`, `404`). |
| 5. SQL basics | Yes | Reviewed `SELECT`, `WHERE`, `JOIN`, `GROUP BY`, primary keys, and foreign keys. |
| 6. Keeping secrets safe | Yes | Reviewed keeping local secrets in `.dev.vars` (ignored by `.gitignore`), using Wrangler secrets in production, and revoking leaked keys immediately. |
| 7. Working with Claude in a Claude project | Yes | Reviewed the repo's skills (`build-mcp-server`, `build-mcp-app`, `build-mcpb`) and safe human-in-the-loop/Git practices. |