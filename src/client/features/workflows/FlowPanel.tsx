import { useEffect, useReducer } from "react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en } from "../generation/common.ts";
import { group } from "./author.ts";
import { panel } from "./Library.tsx";
import { RunPanel } from "./RunPanel.tsx";
import { StepEditor } from "./StepEditor.tsx";

export type StepPreview = { canvasId: string; nodeId: string; mode?: "only" | "downstream" };

export function FlowPanel({
  engine,
  canvasId,
  stepPreview,
  previewStep,
  consumePreview,
}: {
  engine: ReadyBoard;
  canvasId: string;
  stepPreview?: StepPreview;
  previewStep: (id: string, mode?: "only" | "downstream") => void;
  consumePreview: (trigger: StepPreview) => void;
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
  )
    return (
      <div className={panel}>
        <button type="button" className={btn} onClick={() => group(engine, [...ids])}>
          {en() ? "Group as workflow" : "编组为创作流"}
        </button>
      </div>
    );
  const node = ids.length === 1 ? board.nodes.get(ids[0]) : undefined;
  if (node?.type === "frame")
    return <RunPanel key={node.id} engine={engine} canvasId={canvasId} frameId={node.id} />;
  if (!node) return null;
  const editor =
    node.parentId || node.type === "llm" ? (
      <StepEditor key={node.id} engine={engine} node={node} preview={() => previewStep(node.id)} />
    ) : undefined;
  if (node.type !== "processing" && node.type !== "llm")
    return editor && <section className={panel}>{editor}</section>;
  return (
    <RunPanel
      key={node.id}
      engine={engine}
      canvasId={canvasId}
      nodeId={node.id}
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
