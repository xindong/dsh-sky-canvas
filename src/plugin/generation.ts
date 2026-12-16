import type { Context } from "@deepseek-ai/cordis";
import { defineTool } from "@deepseek-ai/dsh-tools";
import type { Generation } from "../server/features/generation/service.js";
import { cancellation, inspection } from "../shared/schemas/aigc.js";
import { active, type Job } from "../shared/schemas/generation.js";
import { modelLabel } from "../shared/schemas/image-models.js";
import { definition } from "../shared/schemas/model-spec.js";
import { jsonOutput, jsonValue } from "./playbook-tools.js";
import {
  followInstructions,
  followUp,
  models,
  submitFields,
  submitGeneration,
} from "./submission.js";

function summary(j: Job) {
  return {
    generationId: j.id,
    status: j.status,
    model: j.model,
    canvas_id: j.canvasId,
    nodeId: j.nodeId,
    progress: j.progress,
  };
}
function deliver(j: Job) {
  const kind = j.model.startsWith("eleven")
    ? "audio"
    : j.model.includes("seedance")
      ? "video"
      : "image";
  const media = j.assetId
    ? {
        assetId: j.assetId,
        label: modelLabel(j.model),
        kind,
        url: "/sky-canvas/api/assets/" + encodeURIComponent(j.assetId) + "/content",
        source: { type: "url", url: "sky-result:" + j.assetId },
      }
    : undefined;
  return {
    ...summary(j),
    media,
    params: j.compiled,
    error: j.error,
    http: j.http,
    retryDownload: j.status === "retry",
    canResume: j.status === "unknown" && !!j.remote,
  };
}
async function inspect(service: Generation, raw: unknown, signal: AbortSignal) {
  const a = inspection.parse(raw);
  if (a.history)
    return {
      history: (await service.history(30)).map((j) => ({
        ...summary(j),
        intent: j.prompt.slice(0, 120),
        created: j.created,
      })),
    };
  const ids = [
    ...new Set([...(a.generationId ? [a.generationId] : []), ...(a.generationIds ?? [])]),
  ];
  if (!ids.length) {
    const available = await models(service);
    if (!a.target) return { models: available };
    const entry = available.find((m) => m.target === a.target || m.model === a.target);
    if (!entry) throw Error("未配置该生成模型");
    const def = definition(entry.model);
    return { ...entry, input: def.input, scenarios: def.scenarios };
  }
  if (a.generationId && (a.retryDownload || a.resume))
    await service.action(a.generationId, a.retryDownload ? "download" : "resume");
  const jobs = await service.poll(ids, signal, a.waitSeconds ?? 0);
  const items = [],
    pending = [];
  for (const [i, j] of jobs.entries()) {
    if (!j) items.push({ generationId: ids[i], status: "not_found" });
    else if (active(j)) pending.push(summary(j));
    else items.push(deliver(j));
  }
  const pendingGenerationIds = pending.map((j) => j.generationId);
  return {
    items,
    pending,
    pendingGenerationIds,
    done: !pending.length,
    timedOut: !!a.waitSeconds && !items.length,
    ...followUp(pendingGenerationIds),
  };
}
const generationId = { type: "string", description: "提交回执中的 generationId" } as const;
export function installGeneration(ctx: Context, service: Generation) {
  const run = ctx.tools.register(
    defineTool({
      name: "run_aigc",
      environment: "independent",
      description:
        "普通对话生成或修改图片、视频、配音，无需画布，结果进入对话和素材库。仅用户明确要求时提交，提示与参考图将发送给供应商，可能收费。画布消息或用户要求写入画布只用 draw_canvas(type=generate)，两者只选一个。" +
        followInstructions,
      parameters: {
        ...submitFields,
        inputs: {
          type: "array",
          description: "有序参考图，填素材库或上次生成结果的 assetId",
          items: {
            type: "object",
            properties: { assetId: { type: "string", required: true } },
            additionalProperties: false,
          },
        },
      },
      output: jsonOutput,
      execute: (raw, exec) => submitGeneration(service, raw, exec),
    }),
  );
  const check = ctx.tools.register(
    defineTool({
      name: "inspect_aigc",
      environment: "independent",
      description:
        "不传参查可用模型与连接，空时引导设置 → AIGC 供应商。查询生成任务时按 next 立即续查未完成项，直到 done。items 为已结束项，media 自动在对话显示。unknown 先核实账单，不重新提交。已生成素材可用 media.source 调 draw_canvas create。",
      parameters: {
        generationId,
        generationIds: {
          type: "array",
          items: { type: "string" },
          description: "批量或续查未完成 ID，最多 32 个",
        },
        waitSeconds: { type: "integer", description: "等待新结果的上限 0–60 秒，默认立即查询" },
        history: { type: "boolean", description: "最近生成记录" },
        target: { type: "string", description: "查指定模型的能力定义" },
        retryDownload: { type: "boolean", description: "配合单个 generationId 仅重试下载" },
        resume: { type: "boolean", description: "配合单个 generationId 继续跟踪 canResume 任务" },
      },
      output: jsonOutput,
      async execute(raw, exec) {
        exec.signal.throwIfAborted();
        return jsonValue(await inspect(service, raw, exec.signal));
      },
    }),
  );
  const cancel = ctx.tools.register(
    defineTool({
      name: "cancel_aigc",
      environment: "independent",
      description:
        "按 generationId 停止生成任务的本地跟踪。已经发往供应商的任务可能继续计费，无法撤销。",
      parameters: { generationId: { ...generationId, required: true } },
      output: jsonOutput,
      async execute(raw, exec) {
        exec.signal.throwIfAborted();
        const { generationId: id } = cancellation.parse(raw);
        const cancelled = await service.action(id, "cancel");
        const job = (await service.get(id))?.data;
        return jsonValue({
          generationId: id,
          cancelled,
          status: job?.status ?? "not_found",
          providerCancellationConfirmed: false,
        });
      },
    }),
  );
  return () => {
    cancel();
    check();
    run();
  };
}
