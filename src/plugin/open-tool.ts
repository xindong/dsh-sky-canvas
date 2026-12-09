import type { Context } from "@deepseek-ai/cordis";
import { defineTool } from "@deepseek-ai/dsh-tools";
import type { CanvasDatabase } from "../server/db/index.js";
import { createCanvasRoutes } from "../server/features/canvases/canvases.routes.js";
import type { WorkbenchCommands } from "../server/features/workbench/commands.js";
import { openCanvasSchema } from "../shared/schemas/agent.schema.js";
import { jsonOutput, jsonValue } from "./playbook-tools.js";
export function installOpenTool(
  ctx: Context,
  database: CanvasDatabase,
  commands: WorkbenchCommands,
) {
  return ctx.tools.register(
    defineTool({
      name: "open_canvas",
      environment: "independent",
      description:
        "仅在用户明确要求打开、查看或新建画布时调用。不要在读写后自动打开。canvas_id 打开已有画布；create_name 新建并打开；省略时打开当前页面画布。画布与会话独立。需当前会话的 DSH 页面在线，工具等待真实页面确认。",
      parameters: { canvas_id: { type: "string" }, create_name: { type: "string" } },
      output: jsonOutput,
      async execute(raw, exec) {
        const input = openCanvasSchema.parse(raw);
        exec.signal.throwIfAborted();
        const target = commands.target(exec.agent?.session.id);
        const routes = createCanvasRoutes(database);
        let id = input.canvas_id ?? target.canvasId;
        let name: string | undefined;
        if (input.create_name) {
          const response = await routes.request("/canvases", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: input.create_name }),
          });
          if (!response.ok) throw new Error("创建画布失败");
          const { item } = await response.json();
          id = item.id;
          name = item.name;
        }
        if (!id) {
          const list = await (await routes.request("/canvases")).json();
          id = list.items[0]?.id;
        }
        if (!id || !(await routes.request("/canvases/" + encodeURIComponent(id))).ok)
          throw new Error("找不到画布，请传 canvas_id 或 create_name");
        try {
          await commands.open(target.clientId, id, exec.signal);
        } catch (cause) {
          throw new Error(
            (name ? "已新建画布「" + name + "」，canvas_id: " + id + "；" : "") + String(cause),
          );
        }
        return jsonValue({ ok: true, canvasId: id, ...(name ? { created: true, name } : {}) });
      },
    }),
  );
}
