import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Plan, Run } from "../../../shared/schemas/workflow.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en } from "../generation/common.ts";
import { request, WorkflowRequestError } from "./api.ts";
import type { StepPreview } from "./FlowPanel.tsx";
import { FrameActions } from "./FrameActions.tsx";
import { panel } from "./Library.tsx";

const names: Record<string, string> = {
  pending: "待执行",
  input: "输入",
  cached: "复用",
  succeeded: "已完成",
  running: "执行中",
  cancelled: "已取消",
  unknown: "结果待核实",
  failed: "失败",
  blocked: "依赖未完成",
};
export function RunPanel({
  engine,
  canvasId,
  frameId,
  nodeId,
  trigger,
  consumePreview,
  children,
}: {
  engine: ReadyBoard;
  canvasId: string;
  frameId?: string;
  nodeId?: string;
  trigger?: StepPreview;
  consumePreview?: (trigger: StepPreview) => void;
  children?: ReactNode;
}) {
  const pending = useRef(false);
  const lastTrigger = useRef<StepPreview>(undefined);
  const [plan, preview] = useState<Plan>();
  const [run, update] = useState<Run>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const english = en();
  const [offline, setOffline] = useState(false);
  const runId = run?.id;
  const active = run?.status === "running";
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const found = runId
          ? await request<Run>(runId)
          : (await request<Run[]>(`history/${encodeURIComponent(canvasId)}`)).find(
              (r) => r.nodeId === nodeId && (!!nodeId || r.frameId === frameId),
            );
        if (stopped) return;
        setOffline(false);
        if (found) update(found);
        if (found?.status === "running") timer = setTimeout(read, 1000);
      } catch {
        if (!stopped) {
          setOffline(true);
          timer = setTimeout(read, 3000);
        }
      }
    }
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [canvasId, frameId, nodeId, runId]);
  async function action(
    kind: "preview" | "confirm" | "cancel",
    rerun = false,
    mode: "only" | "downstream" = "only",
  ) {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    fail("");
    try {
      if (kind === "preview") {
        await engine.save();
        preview(
          await request<Plan>(
            kind,
            nodeId ? { canvasId, nodeId, mode } : { canvasId, frameId, rerun },
          ),
        );
      } else if (kind === "confirm" && plan) {
        await engine.save();
        update(await request<Run>(kind, { id: plan.id, signature: plan.signature, confirm: true }));
        preview(undefined);
      } else if (kind === "cancel" && run) update(await request<Run>(kind, { id: run.id }));
    } catch (e) {
      const retry = kind === "confirm" && !(e instanceof WorkflowRequestError);
      if (!retry) preview(undefined);
      const text = retry
        ? ["Confirm again to check this run", "再次确认可查询本次执行"]
        : ["Check inputs and preview again", "请检查节点和模型后重新预览"];
      fail(`${text[english ? 0 : 1]} (${e instanceof Error ? e.message : "error"})`);
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  const startPreview = useEffectEvent((next: StepPreview) => {
    consumePreview?.(next);
    void action("preview", false, next.mode ?? "only");
  });
  useEffect(() => {
    if (trigger && trigger !== lastTrigger.current) {
      lastTrigger.current = trigger;
      startPreview(trigger);
    }
  }, [trigger]);
  if (nodeId && !children && !plan && !run && !busy && !error) return null;
  const shown = plan ?? run;
  const down = (shown?.mode ?? trigger?.mode) === "downstream";
  const labels = nodeId
    ? down
      ? ["Downstream run", "向下游执行"]
      : ["Step run", "单节点执行"]
    : ["Workflow", "创作流"];
  const title = labels[english ? 0 : 1];
  return (
    <section className={panel} aria-label={nodeId ? title : undefined}>
      {(shown || frameId || error) && <strong>{title}</strong>}
      {run && !plan && <span> · {english ? run.status : names[run.status]}</span>}
      {run?.status === "unknown" && !plan && (
        <p>
          {english
            ? "Check generation history before retrying."
            : "结果待核实，请先检查生成记录。系统不会自动重发。"}
        </p>
      )}
      {!active &&
        !plan &&
        (frameId ? (
          <FrameActions engine={engine} canvasId={canvasId} frameId={frameId} />
        ) : (
          children
        ))}
      {shown?.steps.map((s) => (
        <div key={s.id} className="sky:my-2 sky:break-words">
          {s.generation?.model ?? (s.type === "llm" ? shown.model?.model : s.type)} ·{" "}
          {english ? s.state : names[s.state]}
          <div className="sky:line-clamp-2 sky:text-muted-foreground">
            {s.prompt || s.output || s.id}
          </div>
        </div>
      ))}
      {plan && (
        <p>
          {english ? "Potentially billable steps" : "可能计费的步骤"} ·{" "}
          {plan.steps.filter((s) => s.state === "pending").length}
        </p>
      )}
      {offline && <p role="alert">{english ? "Retrying status…" : "正在重试读取状态…"}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="sky:mt-3 sky:flex sky:flex-wrap sky:gap-2">
        {active ? (
          <button type="button" className={btn} disabled={busy} onClick={() => action("cancel")}>
            {english ? "Cancel" : "取消执行"}
          </button>
        ) : plan ? (
          <>
            <button type="button" className={btn} disabled={busy} onClick={() => action("confirm")}>
              {english ? "Confirm and run" : "确认执行"}
            </button>
            <button type="button" className={btn} onClick={() => preview(undefined)}>
              {english ? "Back" : "返回"}
            </button>
          </>
        ) : frameId ? (
          <>
            <button type="button" className={btn} disabled={busy} onClick={() => action("preview")}>
              {english ? "Preview" : "预览执行"}
            </button>
            {run && (
              <button
                type="button"
                className={btn}
                disabled={busy}
                onClick={() => action("preview", true)}
              >
                {english ? "Preview full rerun" : "预览全部重跑"}
              </button>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
