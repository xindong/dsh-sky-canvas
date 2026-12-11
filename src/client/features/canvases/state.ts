import type { PixiBoard } from "pixiboardjs";
import { create } from "zustand";
export interface SelectedNode {
  id: string;
  name: string;
  type: string;
  assetId?: string;
  text?: string;
}
interface CanvasState {
  selectedId?: string;
  nodes: SelectedNode[];
  select(id: string): void;
  selectNodes(nodes: SelectedNode[]): void;
  deselect?: (id: string) => void;
}
export const useCanvasState = create<CanvasState>((set) => ({
  nodes: [],
  select: (selectedId) => set({ selectedId, nodes: [] }),
  selectNodes: (nodes) => set({ nodes }),
}));

export function bindBoardSelection(board: PixiBoard) {
  const report = () => {
    useCanvasState.getState().selectNodes(
      board.selection.get().map((id) => {
        const node = board.nodes.get(id);
        return {
          id,
          name: node?.name ?? id,
          type: node?.type ?? "",
          assetId: node?.assetRefs?.primary?.assetId,
          text: typeof node?.props.text === "string" ? node.props.text.slice(0, 36) : undefined,
        };
      }),
    );
  };
  board.selection.set(
    useCanvasState
      .getState()
      .nodes.map((node) => node.id)
      .filter((id) => board.nodes.get(id)),
  );
  const off = board.on("selection:change", report);
  const deselect = (id: string) =>
    board.selection.set(board.selection.get().filter((selectedId) => selectedId !== id));
  useCanvasState.setState({ deselect });
  report();
  return () => {
    off();
    if (useCanvasState.getState().deselect === deselect) {
      useCanvasState.setState({ deselect: undefined });
    }
  };
}
