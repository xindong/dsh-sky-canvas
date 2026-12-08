import { create } from "zustand";
export const useCanvasState = create<{ selectedId?: string; select: (id: string) => void }>(
  (set) => ({
    selectedId: undefined,
    select: (selectedId) => set({ selectedId }),
  }),
);
