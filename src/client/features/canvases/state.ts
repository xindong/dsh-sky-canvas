import { create } from "zustand";
export interface SelectedImage {
  id: string;
  url: string;
  name: string;
  mime: string;
}
interface CanvasState {
  selectedId?: string;
  images: SelectedImage[];
  panByCanvas: Record<string, { x: number; y: number }>;
  setPan(id: string, pan: { x: number; y: number }): void;
  select(id: string): void;
  selectImages(images: SelectedImage[]): void;
  deselect(id: string): void;
}
export const useCanvasState = create<CanvasState>((set) => ({
  images: [],
  panByCanvas: {},
  setPan: (id, pan) => set((state) => ({ panByCanvas: { ...state.panByCanvas, [id]: pan } })),
  select: (selectedId) => set({ selectedId, images: [] }),
  selectImages: (images) => set({ images }),
  deselect: (id) => set((state) => ({ images: state.images.filter((image) => image.id !== id) })),
}));
