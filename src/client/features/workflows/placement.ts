import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { nextPosition } from "./author.ts";

export async function placeInFrame(engine: ReadyBoard, ids: string[], frameId?: string) {
  const { board } = engine;
  if (!frameId || board.nodes.get(frameId)?.type !== "frame") return engine.arrange(ids);
  const at = nextPosition(board, frameId);
  await engine.arrange(ids, { at });
  if (!engine.host.isConnected || !board.nodes.get(frameId)) return;
  board.transaction("Add workflow images", () => {
    for (const id of ids) {
      const n = board.nodes.get(id);
      if (n?.type !== "image") continue;
      board.nodes.update(id, nextPosition(board, frameId));
      board.nodes.reparent([id], frameId, { expandContainer: true });
    }
  });
  engine.commands.focusNodes([frameId]);
}
