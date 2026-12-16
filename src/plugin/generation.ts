import type { Context } from "@deepseek-ai/cordis";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { z } from "zod";
import type { SelectionRegistry } from "../server/features/conversations/selection.js";
import type { Generation } from "../server/features/generation/service.js";
import { capability, requestSchema } from "../shared/schemas/generation.js";
import { modelLabel } from "../shared/schemas/image-models.js";
import { jsonOutput, jsonValue } from "./playbook-tools.js";

const input = z.object({
  op: z.enum(["catalog", "generate", "inspect", "download", "resume", "cancel"]),
  id: z.uuid().optional(),
  providerId: z.uuid().optional(),
  model: z.string().optional(),
  prompt: z.string().optional(),
  canvasId: z.string().optional(),
  sources: z.array(z.string()).optional(),
  params: z.record(z.string(), z.string()).optional(),
});
export function installGeneration(
  ctx: Context,
  service: Generation,
  selections: SelectionRegistry,
) {
  return ctx.tools.register(
    defineTool({
      name: "sky_generate",
      environment: "independent",
      description:
        "画布生图、选图改图、视频、语音。画面要求全部写进 prompt，供应商参数由 AI 按官方定义编译。先 catalog 查可用连接，空时引导设置→AIGC 供应商。仅用户明确要求时 generate，会向选定供应商发送提示及引用图片并可能收费。每次新请求指定唯一 UUID id，重试保持同 id。自动落回原画布并存素材。未结束立即继续 inspect 同 id 长轮询直到终态，不询问、不重提。unknown 有 remote 用 resume，否则先核实账单。retry 只用 download。cancel 仅停止本地跟踪。",
      parameters: {
        op: {
          type: "string",
          description: "catalog | generate | inspect | download | resume | cancel",
        },
        id: { type: "string", description: "同一生成请求始终复用同一个 UUID" },
        providerId: { type: "string" },
        model: { type: "string" },
        prompt: { type: "string" },
        canvasId: { type: "string" },
        sources: {
          type: "array",
          items: { type: "string" },
          description: "同画布图片节点 ID，默认当前选区，纯文本用 []",
        },
        params: {
          type: "object",
          additionalProperties: true,
          description:
            "可选偏好：ratio、resolution、duration（视频）、voice（语音必填），值为字符串",
        },
      },
      output: jsonOutput,
      async execute(raw, exec) {
        const a = input.parse(raw);
        exec.signal.throwIfAborted();
        const session = exec.agent?.session.id;
        if (!session) throw Error("Session required");
        if (a.op === "catalog")
          return jsonValue(
            (await service.catalog.list()).map((p) => ({
              providerId: p.id,
              name: p.name,
              models: p.models.map((model) => ({
                model,
                label: modelLabel(model),
                ...capability(model),
              })),
            })),
          );
        if (!a.id) throw Error("UUID required");
        if (a.op === "generate") {
          const lease = selections.get(session);
          const canvasId = a.canvasId ?? lease?.canvasId;
          const sources = a.sources ?? (lease?.canvasId === canvasId ? lease?.nodeIds : []) ?? [];
          const request = requestSchema.parse({
            id: a.id,
            canvasId,
            sources,
            providerId: a.providerId,
            model: a.model,
            prompt: a.prompt,
            params: a.params ?? {},
          });
          await service.start(request);
        } else if (a.op !== "inspect") await service.action(a.id, a.op);
        const job = await service.wait(a.id, exec.signal);
        return jsonValue(job ?? { error: "unknown id" });
      },
    }),
  );
}
