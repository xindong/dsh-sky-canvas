// Source: Cindy sky-canvas ui/GenerationEditor.tsx (MIT).
import type { PixiBoard } from "pixiboardjs";
import { useEffect, useReducer } from "react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { effectiveMediaKind } from "../previews/controls/media-utils.ts";
import { useGenerationEdit } from "./edit-state.ts";
import { NodeOverlay } from "./NodeOverlay.tsx";
import { Panel } from "./Panel.tsx";

export const editable = (board: PixiBoard, id: string) => {
  const node = board.nodes.get(id);
  const status = (node?.props as { status?: string } | undefined)?.status;
  return (
    node?.type === "processing" &&
    !node.parentId &&
    ["idle", "failed", "cancelled", "succeeded"].includes(status ?? "idle")
  );
};

const hasResultMedia = (board: PixiBoard, id: string) => {
  const node = board.nodes.get(id);
  if (!node || node.type !== "processing") return false;
  const status = String((node.props as { status?: string } | undefined)?.status ?? "idle");
  if (["submitting", "running", "failed", "retry", "unknown"].includes(status)) return false;
  return Boolean(effectiveMediaKind(node));
};

/** The input panel follows the one selected draft, failed, or explicitly edited generation node. */
export function NodeEditor({
  engine,
  busyNodes,
  previewStep,
}: {
  engine: ReadyBoard;
  busyNodes?: ReadonlySet<string>;
  previewStep: (id: string) => void;
}) {
  const { board, host } = engine;
  const editingId = useGenerationEdit((state) => state.editingId);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const onSelect = () => {
      const [current, ...extra] = board.selection.get();
      const activeEdit = useGenerationEdit.getState().editingId;
      if (activeEdit && (extra.length > 0 || current !== activeEdit))
        useGenerationEdit.getState().setEditingId(undefined);
      redraw();
    };
    const offs = [board.on("change", redraw), board.on("selection:change", onSelect)];
    return () => {
      for (const off of offs) off();
    };
  }, [board]);
  const [id, ...rest] = board.selection.get();
  if (!id || rest.length || busyNodes?.has(id) || !editable(board, id)) return null;
  if (hasResultMedia(board, id) && editingId !== id) return null;
  return (
    <NodeOverlay key={id} board={board} host={host} id={id}>
      <Panel engine={engine} id={id} previewStep={previewStep} />
    </NodeOverlay>
  );
}
