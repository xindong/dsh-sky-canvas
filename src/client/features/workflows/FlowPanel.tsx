import { useEffect, useReducer, useState } from "react";
import type { Plan, Run } from "../../../shared/schemas/workflow.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en } from "../generation/common.ts";

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    "/sky-canvas/api/workflows/" + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const value = await response.json();
  if (!response.ok) throw Error(value.error ?? "invalid");
  return value;
}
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
export function FlowPanel({ engine, canvasId }: { engine: ReadyBoard; canvasId: string }) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const { board } = engine;
  useEffect(() => board.on("selection:change", refresh), [board]);
  const ids = board.selection.get();
  const node = ids.length === 1 ? board.nodes.get(ids[0]) : undefined;
  if (node?.type !== "frame") return null;
  return <FrameRun key={node.id} engine={engine} frameId={node.id} canvasId={canvasId} />;
}
function FrameRun({
  engine,
  canvasId,
  frameId,
}: {
  engine: ReadyBoard;
  canvasId: string;
  frameId: string;
}) {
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
          : (await request<Run[]>("history/" + encodeURIComponent(canvasId))).find(
              (r) => r.frameId === frameId,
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
  }, [canvasId, frameId, runId]);
  async function action(kind: "preview" | "confirm" | "cancel", rerun = false) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      if (kind === "preview") {
        await engine.save();
        preview(await request<Plan>(kind, { canvasId, frameId, rerun }));
      } else if (kind === "confirm" && plan) {
        await engine.save();
        update(await request<Run>(kind, { id: plan.id, signature: plan.signature, confirm: true }));
        preview(undefined);
      } else if (kind === "cancel" && run) update(await request<Run>(kind, { id: run.id }));
    } catch (e) {
      preview(undefined);
      fail(
        (english ? "Check inputs and preview again" : "请检查节点和模型后重新预览") +
          " (" +
          (e instanceof Error ? e.message : "error") +
          ")",
      );
    } finally {
      lock(false);
    }
  }
  const shown = plan ?? run;
  return (
    <section className="sky:absolute sky:top-14 sky:right-4 sky:z-20 sky:max-h-[65%] sky:w-72 sky:overflow-auto sky:rounded-xl sky:border sky:border-border sky:bg-surface sky:p-3 sky:text-xs sky:text-foreground sky:shadow-lg">
      <strong>{english ? "Workflow" : "创作流"}</strong>
      {run && !plan && <span> · {english ? run.status : names[run.status]}</span>}
      {run?.status === "unknown" && !plan && (
        <p>
          {english
            ? "Check generation history before retrying."
            : "结果待核实，请先检查生成记录。系统不会自动重发。"}
        </p>
      )}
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
        ) : (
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
        )}
      </div>
    </section>
  );
}
