import { Sparkles } from "lucide-react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { effectiveMediaKind } from "../previews/controls/media-utils.ts";
import { en, settings } from "./common.ts";
import { createGenerationNode } from "./create.ts";

export function generateAction(
  engine: ReadyBoard,
  menu: { nodeId?: string; linkFrom?: string; at?: { x: number; y: number } },
) {
  const ref = menu.linkFrom ?? menu.nodeId;
  const node = ref ? engine.board.nodes.get(ref) : undefined;
  const kind = effectiveMediaKind(node);
  if (node?.type === "processing" && !menu.linkFrom) {
    const history = {
      label: en() ? "Generation history" : "生成记录",
      icon: Sparkles,
      run: () => settings("history"),
    };
    const at = menu.at;
    if (kind !== "image" || !at) return [history];
    const sources = engine.board.selection
      .get()
      .filter((id) => effectiveMediaKind(engine.board.nodes.get(id)) === "image");
    return [
      {
        label: en() ? "Generate" : "生成",
        icon: Sparkles,
        run: () => createGenerationNode(engine.board, { at, sources }),
      },
      history,
    ];
  }
  if (ref && kind !== "image") return [];
  const at = menu.at;
  if (!at) return [];
  const ids = menu.linkFrom ? [menu.linkFrom] : ref ? engine.board.selection.get() : [];
  const sources = ids.filter((id) => effectiveMediaKind(engine.board.nodes.get(id)) === "image");
  return [
    {
      label: en() ? "Generate" : "生成",
      icon: Sparkles,
      run: () => createGenerationNode(engine.board, { at, sources }),
    },
  ];
}
