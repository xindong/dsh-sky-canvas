import type { PixiBoard } from "pixiboardjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Run } from "../../../shared/schemas/workflow.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { request } from "./api.ts";

export const workflowStateNames: Record<string, string> = {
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

export type ActiveRunsState = {
  runs: Run[];
  activeRuns: Run[];
  busyFrames: ReadonlySet<string>;
  busyNodes: ReadonlySet<string>;
  offline: boolean;
  upsertRun: (run: Run) => void;
  refreshRuns: () => void;
};

export function computeBusySets(runs: readonly Run[]) {
  const busyFrames = new Set<string>();
  const busyNodes = new Set<string>();
  for (const run of runs) {
    if (run.status !== "running") continue;
    if (run.frameId) busyFrames.add(run.frameId);
    for (const step of run.steps) {
      if (step.frameId) busyFrames.add(step.frameId);
      if (step.state === "pending" || step.state === "running") {
        busyNodes.add(step.id);
        for (const dep of step.inputs) busyNodes.add(dep);
      }
    }
  }
  return { busyFrames, busyNodes };
}

export function isNodeFlowBusy(
  board: PixiBoard,
  nodeId: string | undefined,
  busyFrames: ReadonlySet<string>,
  busyNodes: ReadonlySet<string>,
) {
  if (!nodeId) return false;
  if (busyNodes.has(nodeId)) return true;
  const node = board.nodes.get(nodeId);
  if (!node) return false;
  if (node.type === "frame") return busyFrames.has(node.id);
  return Boolean(node.parentId && busyFrames.has(node.parentId));
}

export function matchScopeRun(
  runs: readonly Run[],
  frameId?: string,
  nodeId?: string,
): Run | undefined {
  if (nodeId) {
    return (
      runs.find(
        (r) =>
          r.status === "running" &&
          (r.nodeId === nodeId || r.steps.some((s) => s.id === nodeId && s.state !== "input")),
      ) ?? runs.find((r) => r.nodeId === nodeId)
    );
  }
  if (!frameId) return undefined;
  return (
    runs.find(
      (r) =>
        r.status === "running" &&
        (r.frameId === frameId || r.steps.some((s) => s.frameId === frameId)),
    ) ?? runs.find((r) => !r.nodeId && !r.nodeIds && r.frameId === frameId)
  );
}

export function runProgress(run: Pick<Run, "steps">) {
  const exec = run.steps.filter((s) => s.type === "llm" || s.type === "processing");
  const list = exec.length ? exec : run.steps;
  const total = list.length;
  const completed = list.filter((s) => ["cached", "succeeded"].includes(s.state)).length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { completed, total, percent };
}

const digestRuns = (runs: readonly Run[]) =>
  runs
    .slice(0, 12)
    .map((r) => `${r.id}:${r.status}:${r.steps.map((s) => s.state).join(",")}`)
    .join("|");

export function useActiveRuns(canvasId?: string, engine?: ReadyBoard): ActiveRunsState {
  const [state, setState] = useState<{ canvasId?: string; runs: Run[]; offline: boolean }>({
    canvasId,
    runs: [],
    offline: false,
  });
  const [pollKey, setPollKey] = useState(0);
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const digestRef = useRef<{ canvasId?: string; digest: string; running: boolean }>({
    digest: "",
    running: false,
  });

  const runs = state.canvasId === canvasId ? state.runs : [];
  const offline = state.canvasId === canvasId ? state.offline : false;
  const refreshRuns = useCallback(() => setPollKey((n) => n + 1), []);
  const upsertRun = useCallback(
    (next: Run) => {
      if (next.canvasId !== canvasId) return;
      setState((prev) => {
        const base = prev.canvasId === canvasId ? prev.runs : [];
        return { canvasId, runs: [next, ...base.filter((r) => r.id !== next.id)], offline: false };
      });
      if (next.status === "running") setPollKey((n) => n + 1);
    },
    [canvasId],
  );

  useEffect(() => {
    if (!canvasId) return;
    const activeCanvas = canvasId;
    const reloadSeq = pollKey;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (reloadSeq < 0) return;
      try {
        const items = await request<Run[]>(`history/${encodeURIComponent(activeCanvas)}`);
        if (stopped) return;
        const nextDigest = digestRuns(items);
        const nowRunning = items.some((r) => r.status === "running");
        const prior = digestRef.current;
        if (
          prior.canvasId === activeCanvas &&
          prior.digest &&
          prior.digest !== nextDigest &&
          (prior.running || nowRunning)
        ) {
          void engineRef.current?.refresh();
        }
        digestRef.current = { canvasId: activeCanvas, digest: nextDigest, running: nowRunning };
        setState({ canvasId: activeCanvas, runs: items, offline: false });
        if (nowRunning) timer = setTimeout(poll, 400);
      } catch {
        if (!stopped) {
          setState((prev) => ({
            canvasId: activeCanvas,
            runs: prev.canvasId === activeCanvas ? prev.runs : [],
            offline: true,
          }));
          timer = setTimeout(poll, 3000);
        }
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [canvasId, pollKey]);

  const activeRuns = useMemo(() => runs.filter((r) => r.status === "running"), [runs]);
  const { busyFrames, busyNodes } = useMemo(() => computeBusySets(activeRuns), [activeRuns]);
  useEffect(() => {
    if (!engine) return;
    const bump = () => setPollKey((n) => n + 1);
    const onVisible = () => {
      if (!document.hidden) bump();
    };
    const offChange = engine.board.on("change", (event) => {
      if (event.changeSet.origin !== "ui") bump();
    });
    window.addEventListener("focus", bump);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      offChange();
      window.removeEventListener("focus", bump);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [engine]);
  useEffect(() => {
    if (!engine) return;
    engine.commands.setBusyCheck((id) => isNodeFlowBusy(engine.board, id, busyFrames, busyNodes));
    return () => engine.commands.setBusyCheck(() => false);
  }, [engine, busyFrames, busyNodes]);
  return { runs, activeRuns, busyFrames, busyNodes, offline, upsertRun, refreshRuns };
}
