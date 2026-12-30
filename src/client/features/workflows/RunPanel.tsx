import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Plan } from "../../../shared/schemas/workflow.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en } from "../generation/common.ts";
import type { StepPreview } from "./FlowPanel.tsx";
import { FrameActions } from "./FrameActions.tsx";
import { panel } from "./Library.tsx";
import { executeRunAction, type RunActionKind } from "./run-actions.ts";
import {
  type ActiveRunsState,
  isNodeFlowBusy,
  matchScopeRun,
  workflowStateNames as names,
  runProgress,
} from "./useActiveRuns.ts";

export function RunPanel({
  engine,
  canvasId,
  frameId,
  nodeId,
  trigger,
  consumePreview,
  flowState,
  children,
}: {
  engine: ReadyBoard;
  canvasId: string;
  frameId?: string;
  nodeId?: string;
  trigger?: StepPreview;
  consumePreview?: (trigger: StepPreview) => void;
  flowState: ActiveRunsState;
  children?: ReactNode;
}) {
  const pending = useRef(false);
  const lastTrigger = useRef<StepPreview>(undefined);
  const [plan, preview] = useState<Plan>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const english = en();
  const run = matchScopeRun(flowState.runs, frameId, nodeId);
  const active = run?.status === "running";
  const locked = isNodeFlowBusy(
    engine.board,
    frameId ?? nodeId,
    flowState.busyFrames,
    flowState.busyNodes,
  );

  useEffect(() => {
    if (!plan) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || pending.current) return;
      e.preventDefault();
      e.stopPropagation();
      preview(undefined);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [plan]);

  async function action(kind: RunActionKind, rerun = false, mode: "only" | "downstream" = "only") {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    try {
      await executeRunAction({
        kind,
        rerun,
        mode,
        english,
        engine,
        canvasId,
        frameId,
        nodeId,
        plan,
        run,
        flowState,
        setPlan: preview,
        setError: fail,
      });
    } finally {
      pending.current = false;
      lock(false);
    }
  }

  const startTrigger = useEffectEvent((next: StepPreview) => {
    consumePreview?.(next);
    const mode = next.mode ?? "only";
    void action(mode === "downstream" ? "preview" : "runOnly", false, mode);
  });
  useEffect(() => {
    if (trigger && trigger !== lastTrigger.current) {
      lastTrigger.current = trigger;
      startTrigger(trigger);
    }
  }, [trigger]);

  if (nodeId && !children && !plan && !run && !busy && !error) return null;
  const shown = plan ?? run;
  const progress = run ? runProgress(run) : undefined;
  const down = (shown?.mode ?? trigger?.mode) === "downstream";
  const labels = nodeId
    ? down
      ? ["Downstream run", "向下游执行"]
      : ["Step run", "单节点执行"]
    : ["Workflow", "创作流"];
  const title = labels[english ? 0 : 1];
  const actionBtn = (label: [string, string], onClick: () => void, disabled = busy) => (
    <button type="button" className={btn} disabled={disabled} onClick={onClick}>
      {label[english ? 0 : 1]}
    </button>
  );
  return (
    <section className={panel} aria-label={nodeId ? title : undefined}>
      {(shown || frameId || error) && <strong>{title}</strong>}
      {run && !plan && <span> · {english ? run.status : names[run.status]}</span>}
      {active && !plan && progress && (
        <div data-run-progress className="sky:my-2">
          <div className="sky:flex sky:justify-between sky:text-muted-foreground">
            <span>{english ? "Running…" : "创作流执行中…"}</span>
            <span>{`${progress.completed}/${progress.total}`}</span>
          </div>
          <div className="sky:mt-1 sky:h-1.5 sky:w-full sky:overflow-hidden sky:rounded-full sky:bg-muted">
            <div
              className="sky:h-full sky:bg-primary sky:transition-all"
              style={{ width: `${Math.max(8, progress.percent)}%` }}
            />
          </div>
        </div>
      )}
      {run?.status === "unknown" && !plan && (
        <p>
          {english
            ? "Check generation history before retrying."
            : "结果待核实，请先检查生成记录。系统不会自动重发。"}
        </p>
      )}
      {!active &&
        !plan &&
        (frameId
          ? !locked && <FrameActions engine={engine} canvasId={canvasId} frameId={frameId} />
          : children)}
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
      {flowState.offline && (
        <p role="alert">{english ? "Retrying status…" : "正在重试读取状态…"}</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="sky:mt-3 sky:flex sky:flex-wrap sky:gap-2">
        {active ? (
          actionBtn(["Cancel", "取消执行"], () => action("cancel"))
        ) : plan ? (
          <>
            {actionBtn(["Confirm and run", "确认执行"], () => action("confirm"))}
            {actionBtn(["Back", "返回"], () => preview(undefined))}
          </>
        ) : frameId ? (
          <>
            {actionBtn(["Preview", "预览执行"], () => action("preview"), busy || locked)}
            {run &&
              actionBtn(
                ["Preview full rerun", "预览全部重跑"],
                () => action("preview", true),
                busy || locked,
              )}
          </>
        ) : null}
      </div>
    </section>
  );
}
