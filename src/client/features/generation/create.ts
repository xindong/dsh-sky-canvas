// Source: Cindy sky-canvas board/generationNode.ts (MIT).
import type { PixiBoard } from "pixiboardjs";
import { createNodeId } from "../../../shared/board/id.ts";
import { effectiveMediaKind } from "../previews/controls/media-utils.ts";
import { en } from "./common.ts";

/** A local draft only. Nothing is sent or billed until the panel above the node is submitted. */
export function createGenerationNode(
  board: PixiBoard,
  { at, sources = [] }: { at: { x: number; y: number }; sources?: string[] },
) {
  const all = board.nodes.list();
  const id = createNodeId("processing", new Set(all.map((n) => n.id)));
  const width = 320,
    height = 240;
  board.transaction("Create generation node", () => {
    void board.nodes.create({
      id,
      type: "processing",
      name: en() ? "Generate" : "生成",
      x: Math.round(at.x - width / 2),
      y: Math.round(at.y - height / 2),
      width,
      height,
      zIndex: Math.max(0, ...all.map((n) => n.zIndex)) + 1,
      props: { status: "idle" },
    });
    for (const source of sources)
      if (
        all.some(
          (n) =>
            n.id === source &&
            !n.parentId &&
            (effectiveMediaKind(n) === "image" || n.type === "text" || n.type === "llm"),
        )
      )
        board.connections.create({ source, target: id });
  });
  board.selection.set([id]);
  return id;
}
