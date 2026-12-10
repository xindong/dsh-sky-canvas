import type { Context } from "@deepseek-ai/cordis";
import type { ToolDefinition, ToolRunContext } from "@deepseek-ai/dsh-tools";
import { Hono } from "hono";
import { installPlaybookTools } from "../../plugin/playbook-tools.js";
import { installCanvasTools } from "../../plugin/tools.js";
import type { CanvasDatabase } from "../db/index.js";
import type { ImportTracker } from "../features/canvases/importing.js";
import { agentContext } from "../features/conversations/agent-context.js";
import type { SelectionRegistry } from "../features/conversations/selection.js";
import { PlaybookStore } from "../features/playbooks/store.js";

/** Dev-host only (never mounted by the plugin): lets a browser act as the DSH Agent. */
export function createDevRoutes({
  database,
  selections,
  exportDir,
  imports,
}: {
  database: CanvasDatabase;
  selections: SelectionRegistry;
  exportDir: string;
  imports?: ImportTracker;
}) {
  const tools = new Map<string, ToolDefinition>();
  const ctx = {
    tools: {
      register: (tool: ToolDefinition) => {
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
  } as unknown as Context;
  installCanvasTools(ctx, database, selections, exportDir, imports);
  installPlaybookTools(ctx, new PlaybookStore(database));
  return new Hono()
    .basePath("/sky-canvas/api/dev")
    .get("/tools", (c) => c.json({ tools: [...tools.keys()].sort() }))
    .get("/agent-context", async (c) =>
      c.json({
        text: (await agentContext(database, selections, c.req.query("sessionId") ?? "")) ?? null,
      }),
    )
    .post("/tools/:name", async (c) => {
      const tool = tools.get(c.req.param("name"));
      if (!tool) return c.json({ error: "unknown_tool" }, 404);
      const exec = { signal: c.req.raw.signal } as ToolRunContext;
      try {
        return c.json({ result: await tool.execute(await c.req.json().catch(() => ({})), exec) });
      } catch (cause) {
        return c.json({ error: String(cause) }, 500);
      }
    });
}
