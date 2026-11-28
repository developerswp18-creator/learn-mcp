import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import worker from "../src/index";

describe("learn-mcp-step-01 stateless concurrency", () => {
  it("handles 20 concurrent greet calls with distinct names without mixing state", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `User-${i + 1}`);

    const results = await Promise.all(
      names.map(async (name, index) => {
        const request = new Request("http://localhost/mcp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: index + 1,
            method: "tools/call",
            params: {
              name: "greet",
              arguments: { name },
            },
          }),
        });

        const ctx = createExecutionContext();
        const response = await worker.fetch(request, env, ctx);
        await waitOnExecutionContext(ctx);
        const text = await response.text();
        return { name, status: response.status, text };
      }),
    );

    for (const item of results) {
      expect(item.status).toBe(200);
      expect(item.text).toContain(item.name);
      for (const otherName of names) {
        if (otherName !== item.name) {
          expect(item.text).not.toContain(otherName);
        }
      }
    }
  });
});