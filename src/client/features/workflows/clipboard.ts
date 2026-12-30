import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument, BoardNode } from "pixiboardjs/core";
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
export function copySelection(board: PixiBoard, targetIds?: readonly string[]) {
  const { nodes, children } = selectedGraph(
    board.document.toJSON(),
    targetIds ?? board.selection.get(),
  );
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

export function duplicateInFrame(board: PixiBoard, nodeId: string) {
  pasteSelection(board, copySelection(board, [nodeId]), 40);
}

function detachOutsideCopy(source: BoardNode): BoardNode {
  const props = (source.props ?? {}) as Record<string, unknown>;
  const succeeded = props.status === "succeeded";
  if (source.type === "processing" && succeeded && source.assetRefs?.primary) {
    const copy = structuredClone(source);
    const nextProps: Record<string, unknown> = {
      ...(copy.props as Record<string, unknown>),
      status: "idle",
    };
    delete nextProps.generationId;
    delete nextProps.runId;
    delete nextProps.message;
    copy.props = nextProps as BoardNode["props"];
    delete copy.parentId;
    return copy;
  }
  if (source.type === "llm" && succeeded && typeof props.output === "string" && props.output) {
    const copy = freshNode(source);
    copy.props = { ...(copy.props as object), output: props.output };
    delete copy.parentId;
    return copy;
  }
  const copy = freshNode(source);
  delete copy.parentId;
  return copy;
}

export function duplicateOutOfFrame(board: PixiBoard, nodeId: string): string | undefined {
  const source = board.nodes.get(nodeId);
  if (!source?.parentId) return undefined;
  const frame = board.nodes.get(source.parentId);
  const taken = new Set(board.nodes.list().map((n) => n.id));
  const copy = detachOutsideCopy(source);
  copy.id = createNodeId(copy.type, taken);
  copy.x = frame ? Math.round(frame.x + frame.width + 64) : source.x + 320;
  copy.y = source.y;
  copy.zIndex = Math.max(0, ...board.nodes.list().map((n) => n.zIndex)) + 1;
  board.transaction("Clone outside workflow", () => {
    void board.nodes.create(copy);
  });
  board.selection.set([copy.id]);
  notify(en() ? "Copied outside workflow" : "已复制到创作流外");
  return copy.id;
}

export function ungroupFrame(board: PixiBoard, frameId: string) {
  if (board.nodes.get(frameId)?.type !== "frame") return;
  const ids = board.nodes.childrenOf(frameId).map((n) => n.id);
  board.transaction("Ungroup workflow", () => {
    if (ids.length) board.nodes.reparent(ids, null);
    board.nodes.remove(frameId);
  });
  board.selection.set(ids);
}
