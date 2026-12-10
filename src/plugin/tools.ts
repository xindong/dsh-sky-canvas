import type { Context } from "@deepseek-ai/cordis";
import { defineTool } from "@deepseek-ai/dsh-tools";
import type {} from "@deepseek-ai/dsh-working-directory";
import type { CanvasDatabase } from "../server/db/index.js";
import { needsWorkdir } from "../server/features/assets/sources.js";
import { callCanvasAgent } from "../server/features/canvases/agent.js";
import { listCanvases } from "../server/features/canvases/discovery.js";
import { inspectFiles } from "../server/features/canvases/files.js";
import type { ImportTracker } from "../server/features/canvases/importing.js";
import type { SelectionRegistry } from "../server/features/conversations/selection.js";
import { jsonOutput, jsonValue } from "./playbook-tools.js";

const canvasId = {
  type: "string",
  description: "画布 ID；省略取当前会话在线页面的画布（不将画布绑定会话）。",
} as const;
const ids = { type: "array", items: { type: "string" } } as const;
const objects = { type: "array", items: { type: "object", additionalProperties: true } } as const;
export function installCanvasTools(
  ctx: Context,
  database: CanvasDatabase,
  selections: SelectionRegistry,
  exportDir: string,
  imports?: ImportTracker,
) {
  const read = ctx.tools.register(
    defineTool({
      name: "inspect_canvas",
      environment: "independent",
      description:
        "只读查看画布。map 紧凑关系图；nodes 节点详情；assets 素材信息；canvases 全部画布；files 按节点 ids 取只读原件本机路径，文本附正文。页面支持多格式预览，本工具不发送二进制附件或封面附件。",
      parameters: {
        canvas_id: canvasId,
        type: {
          type: "string",
          enum: ["map", "nodes", "assets", "canvases", "files"],
          required: true,
        },
        ids,
        types: ids,
        kinds: ids,
        fields: ids,
        focus: ids,
        area: { type: "object", additionalProperties: true },
        limit: { type: "integer" },
        cursor: { type: "string" },
        budget: { type: "integer" },
      },
      output: jsonOutput,
      async execute({ canvas_id, ...input }, exec) {
        exec.signal.throwIfAborted();
        const current = selections.get(exec.agent?.session.id ?? "")?.canvasId;
        if (input.type === "canvases") return jsonValue(await listCanvases(database, current));
        const id = canvas_id ?? current;
        if (!id) throw new Error("请传 canvas_id；用 inspect_canvas type:canvases 查询画布");
        if (input.type === "files")
          return jsonValue(await inspectFiles(database, id, input, exportDir, exec.signal));
        return jsonValue({
          canvas_id: id,
          ...(await callCanvasAgent(database, id, "canvas.read", input, exec.signal)),
        });
      },
    }),
  );
  const write = ctx.tools.register(
    defineTool({
      name: "draw_canvas",
      environment: "independent",
      description:
        "原子创建/修改/删除节点与连线或 tidy 整理。便签 text 正文用 content；文档 markdown/html/text-file；媒体 image/video/audio/model/file。node.source 支持 {type:content,content}、{type:url,url}、{type:file,path}，path 为当前本地会话工作目录内文件。省略 x/y 自动避让，near 贴节点旁，connections 为 {from,to}。update.edits 局部改字；delete.connections 按起终点删线。改媒体应新建并连线保留原件。不会自动打开页面，不发送附件。",
      parameters: {
        canvas_id: canvasId,
        type: { type: "string", enum: ["create", "update", "delete", "tidy"], required: true },
        nodes: objects,
        connections: objects,
        nodeIds: ids,
        connectionIds: ids,
      },
      output: jsonOutput,
      async execute({ canvas_id, ...input }, exec) {
        const id = canvas_id ?? selections.get(exec.agent?.session.id ?? "")?.canvasId;
        if (!id) throw new Error("请传 canvas_id；用 inspect_canvas type:canvases 查询画布");
        const cwd =
          needsWorkdir(input) && exec.agent && !ctx.workingDirectory.environment(exec.agent.session)
            ? await ctx.workingDirectory.ensure(exec.agent, exec.signal)
            : undefined;
        return jsonValue({
          canvas_id: id,
          ...(await callCanvasAgent(
            database,
            id,
            "canvas.write",
            input,
            exec.signal,
            cwd,
            imports,
          )),
        });
      },
    }),
  );
  return () => {
    write();
    read();
  };
}
