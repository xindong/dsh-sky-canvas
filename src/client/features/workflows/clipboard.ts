import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";
import { freshNode } from "../../../shared/board/flow-template.ts";
import { createNodeId } from "../../../shared/board/id.ts";
import { notify } from "../canvases/feedback.ts";
import { en } from "../generation/common.ts";

export function selectedGraph(doc: BoardDocument, selected: readonly string[]) {
  const ids = new Set(selected);
  const nodes = doc.nodes.filter((n) => ids.has(n.id) || (n.parentId && ids.has(n.parentId)));
  const children = new Set(nodes.filter((n) => n.parentId).map((n) => n.id));
  return { nodes: structuredClone(nodes), children };
}
export function copySelection(board: PixiBoard) {
  const { nodes, children } = selectedGraph(board.document.toJSON(), board.selection.get());
  const edges = board.connections
    .list()
    .filter((e) => e.kind === "data" && children.has(e.source) && children.has(e.target))
    .map((e) => ({ source: e.source, target: e.target }));
  return { nodes, edges };
}
export function pasteSelection(
  board: PixiBoard,
  clip: ReturnType<typeof copySelection>,
  offset: number,
) {
  const taken = new Set(board.nodes.list().map((n) => n.id));
  const ids = new Map<string, string>();
  const pasted: string[] = [];
  for (const n of clip.nodes) {
    const id = createNodeId(n.type, taken);
    ids.set(n.id, id);
    taken.add(id);
  }
  const ordered = [...clip.nodes].sort((a, b) => Number(!!a.parentId) - Number(!!b.parentId));
  const nodes = ordered.map((n) => {
    const copy = n.parentId ? freshNode(n) : structuredClone(n);
    copy.id = ids.get(n.id) ?? n.id;
    if (n.parentId) {
      const parent = ids.get(n.parentId);
      if (parent) copy.parentId = parent;
      else if (board.nodes.get(n.parentId)?.type !== "frame") delete copy.parentId;
    }
    if (!n.parentId || !ids.has(n.parentId)) pasted.push(copy.id);
    copy.x += offset;
    copy.y += offset;
    copy.zIndex++;
    return copy;
  });
  if (!nodes.length) return;
  const assets = new Set(board.document.toJSON().assets.map((a) => a.id));
  if (
    nodes.some(
      (n) => n.parentId && n.assetRefs?.primary && !assets.has(n.assetRefs.primary.assetId),
    )
  ) {
    notify(
      en()
        ? "Use a saved template to include images across canvases"
        : "跨画布复制含图片的创作流，请使用保存的模板",
      true,
    );
    return;
  }
  board.transaction("Paste nodes", () => {
    for (const node of nodes) void board.nodes.create(node);
    for (const { source, target } of clip.edges) {
      const a = ids.get(source),
        b = ids.get(target);
      if (a && b) board.connections.create({ source: a, target: b, kind: "data" });
    }
    for (const n of nodes) if (n.parentId) board.nodes.expandContainerToFit(n.parentId);
  });
  board.selection.set(pasted);
}
