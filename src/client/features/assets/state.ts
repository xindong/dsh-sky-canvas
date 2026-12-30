import { create } from "zustand";

export const useAssetPanel = create<{
  frameId?: string;
  canvasId?: string;
  open: boolean;
  setOpen(open: boolean): void;
}>((set) => ({
  open: false,
  setOpen: (open) => set({ open, frameId: undefined, canvasId: undefined }),
}));
