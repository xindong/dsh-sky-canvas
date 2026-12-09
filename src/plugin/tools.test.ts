import { afterEach, expect, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import type { ToolDefinition, ToolRunContext } from "@deepseek-ai/dsh-tools";
import { type CanvasDatabase, createDatabase } from "../server/db/index.js";
import { createCanvasRoutes } from "../server/features/canvases/canvases.routes.js";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { PlaybookStore } from "../server/features/playbooks/store.js";
import { WorkbenchCommands } from "../server/features/workbench/commands.js";
import { installOpenTool } from "./open-tool.js";
import { installPlaybookTools } from "./playbook-tools.js";
import { installCanvasTools } from "./tools.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
test("all five Cindy tools register, execute and dispose; opening requires a real page ack", async () => {
  database = await createDatabase(":memory:");
  const definitions = new Map<string, ToolDefinition>();
  const ctx = {
    tools: {
      register: (tool: ToolDefinition) => {
        definitions.set(tool.name, tool);
        return () => {
          definitions.delete(tool.name);
        };
      },
    },
  } as unknown as Context;
  const selections = new SelectionRegistry();
  const commands = new WorkbenchCommands();
  const disposers = [
    installCanvasTools(ctx, database, selections, ".build/test-exports"),
    installOpenTool(ctx, database, commands),
    installPlaybookTools(ctx, new PlaybookStore(database)),
  ];
  expect([...definitions.keys()].sort()).toEqual([
    "draw_canvas",
    "edit_playbook",
    "inspect_canvas",
    "open_canvas",
    "search_playbook",
  ]);
  const exec = { signal: new AbortController().signal } as ToolRunContext;
  const call = async (name: string, args: unknown) => definitions.get(name)!.execute(args, exec);
  const response = await createCanvasRoutes(database).request("/canvases", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "工具测试" }),
  });
  const { item } = await response.json();
  expect(await call("inspect_canvas", { type: "canvases" })).toMatchObject({
    ok: true,
    data: { type: "canvases" },
  });
  expect(
    await call("draw_canvas", {
      type: "create",
      canvas_id: item.id,
      nodes: [{ type: "text", content: "Tool test" }],
    }),
  ).toMatchObject({ ok: true });
  await expect(call("open_canvas", { canvas_id: item.id })).rejects.toThrow("DSH 页面");
  const client = crypto.randomUUID();
  commands.poll(client);
  const opening = call("open_canvas", { create_name: "工具测试" });
  let command: ReturnType<WorkbenchCommands["poll"]>[number] | undefined;
  for (let n = 0; n < 100 && !command; n++) {
    await new Promise((resolve) => setImmediate(resolve));
    command = commands.poll(client)[0];
  }
  expect(command).toBeDefined();
  commands.acknowledge(client, command!.id);
  expect(await opening).toMatchObject({ ok: true, name: "工具测试 2", created: true });
  const created = await call("edit_playbook", { op: "create", name: "工具秘籍", body: "步骤" });
  expect(created).toMatchObject({ ok: true });
  expect(await call("search_playbook", { query: "工具秘籍", with_body: true })).toMatchObject({
    ok: true,
  });
  for (const dispose of disposers) dispose();
  expect(definitions.size).toBe(0);
});
