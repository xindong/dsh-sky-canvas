import { createHash, randomUUID } from "node:crypto";
import type { ToolRunContext } from "@deepseek-ai/dsh-tools";
import type { Generation } from "../server/features/generation/service.js";
import { boardSubmission, submission } from "../shared/schemas/aigc.js";
import { active, capability, type Job } from "../shared/schemas/generation.js";
import { modelLabel, nativeId } from "../shared/schemas/image-models.js";
import { definition } from "../shared/schemas/model-spec.js";
import { jsonValue } from "./playbook-tools.js";

export const submitFields = {
  intent: { type: "string", description: "创作要求，保留原文、比例、分辨率和时长。重做可省略" },
  kind: {
    type: "string",
    enum: ["image", "video", "audio"],
    description: "媒体类型，默认图片。视频或配音必须指定类型或目标模型",
  },
  target: { type: "string", description: "可选，inspect_aigc 返回的模型 ID 或能力 ID" },
  connectionId: { type: "string", description: "可选，指定 AIGC 供应商连接 UUID" },
  fromGenerationId: {
    type: "string",
    description: "明确要求重做时才用，创建新计费任务，沿用原要求及参考素材",
  },
  params: {
    type: "object",
    additionalProperties: true,
    description: "可选字符串偏好 ratio、resolution、duration，语音必须提供 voice 音色 ID",
  },
} as const;
export const followInstructions =
  "提交后立即按 next.tool 和 next.args 长轮询至终态，不询问、不 sleep、不重复提交。";
export function followUp(ids: string[]) {
  return ids.length
    ? {
        next: { tool: "inspect_aigc", args: { generationIds: ids, waitSeconds: 30 } },
        guidance: followInstructions,
      }
    : {};
}
export async function models(service: Generation) {
  return (await service.catalog.list()).flatMap((p) =>
    p.models.map((model) => ({
      connectionId: p.id,
      name: p.name,
      model,
      target: definition(model).id,
      label: modelLabel(model),
      ...capability(model),
    })),
  );
}
export function receipt(job: Job) {
  return jsonValue({
    generationId: job.id,
    status: job.status,
    model: job.model,
    canvas_id: job.canvasId,
    nodeId: job.nodeId,
    ...followUp([job.id]),
  });
}
// Host replay of the same tool call must not purchase another result, including after a restart.
function jobId(session: string, callId: string) {
  if (!callId) return randomUUID();
  const h = createHash("sha256")
    .update(JSON.stringify([session, callId]))
    .digest("hex");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "5" + h.slice(13, 16),
    "a" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}
export async function submitGeneration(
  service: Generation,
  raw: unknown,
  exec: ToolRunContext,
  board?: { canvasId: string; selection: string[] },
) {
  exec.signal.throwIfAborted();
  const session = exec.agent?.session.id;
  if (!session) throw Error("Session required");
  const a = board ? boardSubmission.parse(raw) : submission.parse(raw);
  const id = jobId(session, exec.callId);
  const existing = await service.get(id);
  if (existing) return receipt(existing.data);
  const prior = a.fromGenerationId ? (await service.get(a.fromGenerationId))?.data : undefined;
  if (
    a.fromGenerationId &&
    (!prior || active(prior) || prior.status === "unknown" || prior.status === "retry")
  )
    throw Error("先用 inspect_aigc 核实原任务，请勿重复生成");
  const prompt = a.intent ?? prior?.prompt;
  if (!prompt) throw Error("请提供 intent");
  const target = a.target ?? (a.kind ? undefined : prior?.model);
  const kind = a.kind ?? (target ? undefined : "image");
  const connection = a.connectionId ?? (a.target || a.kind ? undefined : prior?.providerId);
  const chosen = (await models(service)).find(
    (m) =>
      (!connection || m.connectionId === connection) &&
      (!target || m.target === target || m.model === nativeId(target)) &&
      (!kind || m.kind === kind),
  );
  if (!chosen) throw Error("没有匹配的模型，请用 inspect_aigc 查询或到设置 → AIGC 供应商添加连接");
  const selected = "type" in a ? a.sourceNodeIds : a.inputs?.map((i) => i.assetId);
  const inherited = board
    ? prior?.canvasId === board.canvasId
      ? prior.sources
      : undefined
    : (prior?.referenceIds ?? (!prior?.canvasId ? prior?.sources : undefined));
  if (prior?.sources.length && !selected && !inherited) throw Error("跨画布重做请明确提供参考素材");
  const sources = selected ?? inherited ?? board?.selection ?? [];
  const params = a.params ?? (prior?.model === chosen.model ? prior.params : {});
  exec.signal.throwIfAborted();
  return receipt(
    await service.start(
      {
        id,
        providerId: chosen.connectionId,
        model: chosen.model,
        prompt,
        sources,
        params,
        ...(board ? { canvasId: board.canvasId } : {}),
      },
      session,
    ),
  );
}
