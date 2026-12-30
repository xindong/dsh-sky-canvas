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
import type { Generation } from "../server/features/generation/service.js";
import { authorFlow } from "../server/features/workflows/author.js";
import { inspectFlows } from "../server/features/workflows/inspect.js";
import { jsonOutput, jsonValue } from "./playbook-tools.js";
import { followInstructions, submitGeneration } from "./submission.js";
import { readProperties, writeProperties } from "./tool-schema.js";

const canvasId = {
  type: "string",
  description:
    "画布 ID；省略则用当前会话在线页面正显示的画布。不确定时先 inspect_canvas type:canvases。",
} as const;
export function installCanvasTools(
  ctx: Context,
  database: CanvasDatabase,
  selections: SelectionRegistry,
  exportDir: string,
  imports?: ImportTracker,
  generation?: Generation,
) {
  const read = ctx.tools.register(
    defineTool({
      name: "inspect_canvas",
      environment: "independent",
      description:
        "只读查看画布。type:flows 查模板，map 返回创作流拓扑，nodes 返回容器归属。先用 type:map 看整板（节点 id、类型、坐标、连线、可落点）；要某些节点的详情用 nodes 加 ids/types；要原件的本机路径或文本正文用 files 加 ids；素材尺寸/时长用 assets；不知道画布 id 时用 canvases。用户选中的节点已随消息附上，够用时不必重读。本工具不返回二进制附件，页面自带多格式预览。",
      parameters: readProperties(canvasId),
      output: jsonOutput,
      async execute(args, exec) {
        const { canvas_id, ...input } = args as {
          canvas_id?: string;
          type?: string;
          [key: string]: unknown;
        };
        exec.signal.throwIfAborted();
        const current = selections.get(exec.agent?.session.id ?? "")?.canvasId;
        if (input.type === "flows")
          return jsonValue({ ok: true, data: await inspectFlows(database, input) });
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
        "用 type:flow 搭建、修改、保存或展开创作流，先查技能 sky-canvas。执行须另用 run_flow。可在画布上创建、更新、删除节点与连线，或一键整理布局、调整视角（type:view 平移、缩放、聚焦节点）；一次调用原子生效，要么全成要么全不改。画布消息或指定画布生成媒体用 type:generate，传发送时的 canvas_id、intent、sourceNodeIds。可能收费，自动创建占位、连线并回填，勿另调 run_aigc。create/update/delete/tidy/view/generate 分开调用。选型：便签/标注用 text（正文放 content）；文档 markdown；自包含网页 html；代码/纯文本 text-file；PDF/Office 等 file；媒体 image/video/audio/model（用 source.url 或工作目录文件 path 导入）。不用算坐标：省略 x/y 自动避让，near 贴在某节点旁，connections 填「依据 → 结果」，同批新节点用 ref 互相引用。改图片/视频/3D 时新建节点并从原件连线，不覆盖原件；局部改文字用 update 的 edits。写入不会自动打开页面，用户要看时再调 open_canvas。批量铺放、改图、长文件、失败恢复等不熟的场景，先加载技能 sky-canvas。" +
        followInstructions,
      parameters: writeProperties(canvasId),
      output: jsonOutput,
      async execute(args, exec) {
        const { canvas_id, ...input } = args as {
          canvas_id?: string;
          type?: string;
          [key: string]: unknown;
        };
        const lease = selections.get(exec.agent?.session.id ?? "");
        const id = canvas_id ?? lease?.canvasId;
        if (!id) throw new Error("请传 canvas_id；用 inspect_canvas type:canvases 查询画布");
        if (input.type === "flow")
          return jsonValue({
            ok: true,
            canvas_id: id,
            data: await authorFlow(database, id, input, exec.signal),
          });
        if (input.type === "generate") {
          if (!generation) throw Error("AIGC unavailable");
          return submitGeneration(generation, input, exec, {
            canvasId: id,
            selection: lease?.canvasId === id ? lease.nodeIds : [],
          });
        }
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
