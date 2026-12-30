// Source: Cindy sky-canvas ui/GenerationEditor.tsx (MIT).
import type { PixiBoard } from "pixiboardjs";
import { useEffect, useReducer } from "react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { NodeOverlay } from "./NodeOverlay.tsx";
import { Panel } from "./Panel.tsx";

export const editable = (board: PixiBoard, id: string) => {
  const node = board.nodes.get(id);
  const status = (node?.props as { status?: string } | undefined)?.status;
  return (
    node?.type === "processing" &&
    !node.parentId &&
    ["idle", "failed", "cancelled"].includes(status ?? "")
  );
};

/** The input panel follows the one selected draft or failed generation node. */
export function NodeEditor({
  engine,
  previewStep,
}: {
  engine: ReadyBoard;
  previewStep: (id: string) => void;
}) {
  const { board, host } = engine;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const offs = [board.on("change", redraw), board.on("selection:change", redraw)];
    return () => {
      for (const off of offs) off();
    };
  }, [board]);
  const [id, ...rest] = board.selection.get();
  if (!id || rest.length || !editable(board, id)) return null;
  return (
    <NodeOverlay key={id} board={board} host={host} id={id}>
      <Panel engine={engine} id={id} previewStep={previewStep} />
    </NodeOverlay>
  );
}
