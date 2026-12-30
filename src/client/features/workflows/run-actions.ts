import type { Plan, Run } from "../../../shared/schemas/workflow.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { request, WorkflowRequestError } from "./api.ts";
import type { ActiveRunsState } from "./useActiveRuns.ts";

export type RunActionKind = "runOnly" | "preview" | "confirm" | "cancel";

export async function executeRunAction({
  kind,
  rerun = false,
  mode = "only",
  english,
  engine,
  canvasId,
  frameId,
  nodeId,
  plan,
  run,
  flowState,
  setPlan,
  setError,
}: {
  kind: RunActionKind;
  rerun?: boolean;
  mode?: "only" | "downstream";
  english: boolean;
  engine: ReadyBoard;
  canvasId: string;
  frameId?: string;
  nodeId?: string;
  plan?: Plan;
  run?: Run;
  flowState: ActiveRunsState;
  setPlan: (next: Plan | undefined) => void;
  setError: (message: string) => void;
}) {
  setError("");
  let issued: Plan | undefined;
  try {
    if (kind === "runOnly" && nodeId) {
      await engine.save();
      issued = await request<Plan>("preview", { canvasId, nodeId, mode: "only" });
      const started = await request<Run>("confirm", {
        id: issued.id,
        signature: issued.signature,
        confirm: true,
      });
      flowState.upsertRun(started);
      setPlan(undefined);
    } else if (kind === "preview") {
      await engine.save();
      setPlan(
        await request<Plan>(
          "preview",
          nodeId ? { canvasId, nodeId, mode } : { canvasId, frameId, rerun },
        ),
      );
    } else if (kind === "confirm" && plan) {
      issued = plan;
      await engine.save();
      const started = await request<Run>("confirm", {
        id: plan.id,
        signature: plan.signature,
        confirm: true,
      });
      flowState.upsertRun(started);
      setPlan(undefined);
    } else if (kind === "cancel" && run) {
      flowState.upsertRun(await request<Run>("cancel", { id: run.id }));
    }
  } catch (e) {
    const retry = Boolean(issued) && !(e instanceof WorkflowRequestError);
    setPlan(retry ? issued : undefined);
    const msg = retry
      ? english
        ? "Confirm again to check this run"
        : "再次确认可查询本次执行"
      : english
        ? "Check inputs and preview again"
        : "请检查节点和模型后重新预览";
    setError(`${msg} (${e instanceof Error ? e.message : "error"})`);
  }
}
