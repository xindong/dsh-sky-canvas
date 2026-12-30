import { create } from "zustand";

export const useGenerationEdit = create<{
  editingId?: string;
  setEditingId(id?: string): void;
  toggle(id: string): void;
}>((set) => ({
  editingId: undefined,
  setEditingId: (editingId) => set({ editingId }),
  toggle: (id) => set((state) => ({ editingId: state.editingId === id ? undefined : id })),
}));
