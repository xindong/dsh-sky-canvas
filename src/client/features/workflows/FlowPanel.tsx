import { useEffect, useReducer } from "react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en } from "../generation/common.ts";
import { group } from "./author.ts";
import { panel } from "./Library.tsx";
import { RunPanel } from "./RunPanel.tsx";
import { StepEditor } from "./StepEditor.tsx";
import { type ActiveRunsState, isNodeFlowBusy } from "./useActiveRuns.ts";

export type StepPreview = { canvasId: string; nodeId: string; mode?: "only" | "downstream" };

export function FlowPanel({
  engine,
  canvasId,
  stepPreview,
  previewStep,
  consumePreview,
  flowState,
}: {
  engine: ReadyBoard;
  canvasId: string;
  stepPreview?: StepPreview;
  previewStep: (id: string, mode?: "only" | "downstream") => void;
  consumePreview: (trigger: StepPreview) => void;
  flowState: ActiveRunsState;
}) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const { board } = engine;
  useEffect(() => board.on("selection:change", refresh), [board]);
  useEffect(() => board.on("change", refresh), [board]);
  const ids = board.selection.get();
  if (
    ids.length > 1 &&
    ids.every((id) => {
      const n = board.nodes.get(id);
      return n && !n.parentId && n.type !== "frame";
    })
  ) {
    const busySelection = ids.some((id) => flowState.busyNodes.has(id));
    return (
      <div className={panel}>
        <button
          type="button"
          className={btn}
          disabled={busySelection}
          onClick={() => group(engine, [...ids])}
        >
          {en() ? "Group as workflow" : "编组为创作流"}
        </button>
      </div>
    );
  }
  const node = ids.length === 1 ? board.nodes.get(ids[0]) : undefined;
  if (node?.type === "frame")
    return (
      <RunPanel
        key={node.id}
        engine={engine}
        canvasId={canvasId}
        frameId={node.id}
        flowState={flowState}
      />
    );
  if (!node) return null;
  const locked = isNodeFlowBusy(board, node.id, flowState.busyFrames, flowState.busyNodes);
  const editor =
    node.parentId || node.type === "llm" ? (
      <StepEditor
        key={node.id}
        engine={engine}
        node={node}
        locked={locked}
        preview={() => previewStep(node.id)}
      />
    ) : undefined;
  if (node.type !== "processing" && node.type !== "llm")
    return editor && <section className={panel}>{editor}</section>;
  return (
    <RunPanel
      key={node.id}
      engine={engine}
      canvasId={canvasId}
      nodeId={node.id}
      flowState={flowState}
      trigger={
        stepPreview?.canvasId === canvasId && stepPreview.nodeId === node.id
          ? stepPreview
          : undefined
      }
      consumePreview={consumePreview}
    >
      {editor}
    </RunPanel>
  );
}
