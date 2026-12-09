import type { PixiBoard } from "pixiboardjs";
import { mediaNode } from "./media-utils.ts";

export function pagePosition(page: unknown, count: unknown) {
  const total = Math.max(1, Math.floor(Number(count) || 1));
  return { page: Math.min(total, Math.max(1, Math.floor(Number(page) || 1))), count: total };
}
/** Match Cindy: page navigation persists with the document, without polluting edit history. */
export function setNodePage(board: PixiBoard, id: string, page: number, count?: number) {
  const node = mediaNode(board, id);
  if (!node) return;
  const next = pagePosition(page, count ?? node.props.pageCount).page;
  if (next === (Number(node.props.page) || 1)) return;
  board.transaction(
    "Turn page",
    () => board.nodes.update(id, { props: { ...node.props, page: next } }),
    { origin: "ui", recordHistory: false },
  );
}
