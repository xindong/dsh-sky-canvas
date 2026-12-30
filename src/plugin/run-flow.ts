import { setTimeout as delay } from "node:timers/promises";
import type { Context } from "@deepseek-ai/cordis";
import { defineTool, type PreToolDecision } from "@deepseek-ai/dsh-tools";
import type { SelectionRegistry } from "../server/features/conversations/selection.js";
import type { Workflows } from "../server/features/workflows/service.js";
import { runAction } from "../shared/schemas/flow-tool.js";
import type { Plan, Run, Scope } from "../shared/schemas/workflow.js";
import { jsonOutput, jsonValue } from "./playbook-tools.js";

function describe(plan: Plan) {
  return {
    canvas_id: plan.canvasId,
    frame_id: plan.frameId,
    ...(plan.nodeId ? { node_id: plan.nodeId, node_mode: plan.mode ?? "only" } : {}),
    ...(plan.nodeIds ? { node_ids: plan.nodeIds } : {}),
    model: plan.model?.model,
    steps: plan.steps.map((s) => ({
      id: s.id,
      kind: s.type,
      from: s.inputs,
      state: s.state,
      prompt: s.prompt,
      output: s.output,
      model: s.generation?.model,
      params: s.generation?.params,
      assetId: s.asset,
      generationId: s.jobId,
    })),
  };
}
function receipt(run: Run) {
  return {
    ...describe(run),
    run_id: run.id,
    status: run.status,
    created: run.created,
    next:
      run.status === "running"
        ? {
            tool: "run_flow",
            args: { action: "status", canvas_id: run.canvasId, run_id: run.id, wait_seconds: 30 },
          }
        : undefined,
  };
}
async function read(
  service: Workflows,
  id: string,
  canvas: string,
  seconds: number,
  signal: AbortSignal,
) {
  const end = Date.now() + seconds * 1000;
  while (true) {
    signal.throwIfAborted();
    const run = await service.get(id);
    if (!run || run.canvasId !== canvas) throw Error("run_not_found");
    const remaining = end - Date.now();
    if (run.status !== "running" || remaining <= 0) return run;
    await delay(Math.min(500, remaining), undefined, { signal });
  }
}

export function installFlowTool(ctx: Context, service: Workflows, selections: SelectionRegistry) {
  const removePolicy = ctx.on(
    "tools/pre-execute",
    async (exec, next): Promise<PreToolDecision> => {
      const decision = await next();
      if (decision.kind !== "allow" || exec.name !== "run_flow") return decision;
      const parsed = runAction.safeParse(withoutCanvas(exec.arguments));
      if (!parsed.success || parsed.data.action !== "confirm") return decision;
      return {
        kind: "ask",
        reason: "Confirm potentially billable workflow",
        displayReason: {
          en: "Run the previewed workflow? Model calls may incur charges.",
          "zh-CN": "执行已预览的创作流？调用模型可能产生费用。",
        },
      };
    },
    { prepend: true },
  );
  const remove = ctx.tools.register(
    defineTool({
      name: "run_flow",
      environment: "independent",
      description:
        "预览、确认执行、查询或取消画布上的创作流（整框、单节点、向下游或多选）。只在用户检查预览、明确同意计费后确认，不能重复购买。状态未知时只核对原任务。",
      parameters: {
        action: {
          type: "string",
          required: true,
          enum: ["preview", "confirm", "status", "cancel"],
          description: "preview 只读预览，confirm 经批准执行，status 查进度或历史，cancel 取消",
        },
        canvas_id: { type: "string", description: "画布 ID，默认当前会话页面" },
        frame_id: { type: "string", description: "preview 要执行的完整创作流容器 ID" },
        node_id: { type: "string", description: "preview 要执行的单个步骤节点 ID" },
        node_mode: {
          type: "string",
          enum: ["only", "downstream"],
          description: "配合 node_id：only 仅运行此节点，downstream 从此节点向下游执行",
        },
        node_ids: {
          type: "array",
          items: { type: "string" },
          description: "preview 要执行的多个节点或容器 ID（容器自动展开成员）",
        },
        rerun: { type: "boolean", description: "仅明确要求全量重跑时预览，不使用缓存" },
        confirmation_id: { type: "string", description: "confirm 使用同一会话的预览编号" },
        signature: { type: "string", description: "confirm 原样传回预览签名" },
        confirm: { type: "boolean", description: "用户明确同意执行后才传 true" },
        run_id: {
          type: "string",
          description: "status 或 cancel 的运行编号，status 省略时列最近记录",
        },
        wait_seconds: { type: "integer", description: "status 有运行编号时最多等待 30 秒" },
      },
      output: jsonOutput,
      async execute(args, exec) {
        const sessionId = exec.agent?.session.id;
        if (!sessionId) throw Error("Session required");
        const { canvas_id, flow_id, ...input } = args as {
          canvas_id?: string;
          flow_id?: string;
          action?: string;
        };
        if (input.action === "preview" && typeof flow_id === "string" && flow_id.trim())
          throw Error(
            'run_flow 不直接展开已保存模板。请先调用 draw_canvas({ type: "flow", op: "deploy", flowId }) 展开到画布，再用 frame_id 预览。',
          );
        const canvasId = canvas_id ?? selections.get(sessionId)?.canvasId;
        if (!canvasId) throw Error("请指定 canvas_id");
        const { signal } = exec;
        signal.throwIfAborted();
        const actor = { canvasId, sessionId, signal };
        const a = runAction.parse(input);
        if (a.action === "preview") {
          const scope: Scope = a.frame_id
            ? { canvasId, frameId: a.frame_id, rerun: a.rerun }
            : a.node_id
              ? { canvasId, nodeId: a.node_id, mode: a.node_mode ?? "only" }
              : { canvasId, nodeIds: a.node_ids ?? [], rerun: a.rerun };
          const plan = await service.preview(scope, actor);
          return jsonValue({
            ...describe(plan),
            confirmation_id: plan.id,
            signature: plan.signature,
            expires: plan.expires,
            potentially_billable: plan.steps.filter((s) => s.state === "pending").length,
          });
        }
        if (a.action === "confirm")
          return jsonValue(
            receipt(
              await service.confirm(
                { id: a.confirmation_id, signature: a.signature, confirm: a.confirm },
                actor,
              ),
            ),
          );
        if (!a.run_id)
          return jsonValue({
            canvas_id: canvasId,
            runs: (await service.history(canvasId)).map((r) => ({
              run_id: r.id,
              frame_id: r.frameId,
              ...(r.nodeId ? { node_id: r.nodeId, node_mode: r.mode ?? "only" } : {}),
              ...(r.nodeIds ? { node_ids: r.nodeIds } : {}),
              status: r.status,
              created: r.created,
            })),
          });
        const run = await read(
          service,
          a.run_id,
          canvasId,
          a.action === "status" ? a.wait_seconds : 0,
          signal,
        );
        signal.throwIfAborted();
        return jsonValue(receipt(a.action === "cancel" ? await service.cancel(run.id) : run));
      },
    }),
  );
  return () => {
    remove();
    removePolicy();
  };
}
function withoutCanvas(raw: unknown) {
  if (!raw || typeof raw !== "object") return;
  const { canvas_id: _, ...rest } = raw as Record<string, unknown>;
  return rest;
}
