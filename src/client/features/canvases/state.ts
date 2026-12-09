import { create } from "zustand";
export interface SelectedNode {
  id: string;
  name: string;
  type: string;
}
interface CanvasState {
  selectedId?: string;
  nodes: SelectedNode[];
  select(id: string): void;
  selectNodes(nodes: SelectedNode[]): void;
  deselect(id: string): void;
}
export const useCanvasState = create<CanvasState>((set) => ({
  nodes: [],
  select: (selectedId) => set({ selectedId, nodes: [] }),
  selectNodes: (nodes) => set({ nodes }),
  deselect: (id) => set((state) => ({ nodes: state.nodes.filter((node) => node.id !== id) })),
}));
