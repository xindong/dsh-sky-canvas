import { Sparkles } from "lucide-react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { useCanvasState } from "../canvases/state.ts";
import { en, settings, useGeneration } from "./common.ts";

export function generateAction(
  engine: ReadyBoard,
  menu: { nodeId?: string; linkFrom?: string; at?: { x: number; y: number } },
) {
  const ref = menu.linkFrom ?? menu.nodeId;
  const node = ref ? engine.board.nodes.get(ref) : undefined;
  if (node?.type === "processing")
    return [
      {
        label: en() ? "Generation history" : "生成记录",
        icon: Sparkles,
        run: () => settings("history"),
      },
    ];
  if (ref && node?.type !== "image") return [];
  const canvasId = useCanvasState.getState().selectedId;
  const at = menu.at;
  if (!canvasId || !at) return [];
  const ids = menu.linkFrom ? [menu.linkFrom] : ref ? engine.board.selection.get() : [];
  const sources = ids.filter((id) => engine.board.nodes.get(id)?.type === "image");
  return [
    {
      label: en() ? "Generate" : "生成",
      icon: Sparkles,
      run: () => useGeneration.setState({ draft: { canvasId, at, sources } }),
    },
  ];
}
