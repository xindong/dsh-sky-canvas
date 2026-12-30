import { Frame, MessageSquareText, Sparkles, StickyNote } from "lucide-react";
import type { PixiBoard } from "pixiboardjs";
import { canLink } from "../../../shared/board/flow-links.ts";
import { createNodeId } from "../../../shared/board/id.ts";
import { FRAME_CONTAINER_PADDING as pad } from "../../../shared/board/node-types.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { notify } from "../canvases/feedback.ts";
import { en } from "../generation/common.ts";

type Point = { x: number; y: number };
export function nextPosition(board: PixiBoard, frameId: string) {
  const frame = board.nodes.get(frameId);
  if (frame?.type !== "frame") throw Error("frame");
  const children = board.nodes.childrenOf(frameId);
  return {
    x: children.reduce((r, n) => Math.max(r, n.x + n.width + 72), frame.x + pad.left),
    y: frame.y + pad.top,
  };
}
export function addLlmNode(
  engine: ReadyBoard,
  options: { at?: Point; frameId?: string; linkFrom?: string } = {},
) {
  const { board, host } = engine;
  const source = options.linkFrom ? board.nodes.get(options.linkFrom) : undefined;
  const parentId = options.frameId ?? source?.parentId;
  if (source && !["text", "llm"].includes(source.type)) return;
  if (source && parentId && !canLink(source, { type: "llm", id: "__new__", parentId })) return;
  const all = board.nodes.list();
  const id = createNodeId("llm", new Set(all.map((n) => n.id)));
  const [w, h] = [280, 180];
  const center = () =>
    board.viewport.toWorld({ x: (host.clientWidth || 0) / 2, y: (host.clientHeight || 0) / 2 });
  const fallback = parentId
    ? nextPosition(board, parentId)
    : source
      ? { x: Math.round(source.x + source.width + 90), y: Math.round(source.y) }
      : { x: Math.round(center().x - w / 2), y: Math.round(center().y - h / 2) };
  board.transaction("Add LLM node", () => {
    void board.nodes.create({
      id,
      type: "llm",
      ...(parentId ? { parentId } : {}),
      name: "LLM",
      x: options.at ? Math.round(options.at.x - w / 2) : fallback.x,
      y: options.at ? Math.round(options.at.y - h / 2) : fallback.y,
      width: w,
      height: h,
      zIndex: Math.max(0, ...all.map((n) => n.zIndex)) + 1,
      props: { prompt: "", status: "idle", output: "", outputFormat: "text" },
    });
    if (source && (source.parentId ?? undefined) === (parentId ?? undefined))
      board.connections.create({
        source: source.id,
        target: id,
        ...(parentId ? { kind: "data" } : {}),
      });
    if (parentId) board.nodes.expandContainerToFit(parentId);
  });
  board.selection.set([id]);
  return id;
}
export function addStep(
  engine: ReadyBoard,
  parentId: string,
  type: "text" | "processing" | "llm",
  from?: string,
  at?: Point,
) {
  if (type === "llm") {
    const id = addLlmNode(engine, { at, frameId: parentId, linkFrom: from });
    if (id) engine.commands.focusNodes([id]);
    return;
  }
  const { board } = engine;
  const pos = nextPosition(board, parentId);
  const id = createNodeId(type, new Set(board.nodes.list().map((n) => n.id)));
  if (from && !canLink(board.nodes.get(from), { type, id, parentId })) return;
  board.transaction("Add workflow step", () => {
    void board.nodes.create({
      id,
      type,
      parentId,
      name: type === "text" ? (en() ? "Note" : "便签") : en() ? "Generate" : "生成",
      x: at ? at.x - 140 : pos.x,
      y: at ? at.y - 90 : pos.y,
      width: type === "processing" ? 320 : 280,
      height: type === "processing" ? 240 : 180,
      props:
        type === "text"
          ? { text: "", variant: "note", tone: "yellow", autoFit: true }
          : { status: "idle", draft: { intent: "" } },
    });
    if (from) board.connections.create({ source: from, target: id, kind: "data" });
    board.nodes.expandContainerToFit(parentId);
  });
  engine.commands.focusNodes([id]);
  if (type === "text") engine.editor.open(id);
}
export function group(engine: ReadyBoard, ids: string[] = [], at?: Point) {
  const { board, host } = engine;
  const all = board.nodes.list();
  const selection = all.filter((n) => ids.includes(n.id));
  const edges = board.connections
    .list()
    .filter((e) => ids.includes(e.source) || ids.includes(e.target));
  const id = createNodeId("frame", new Set(all.map((n) => n.id)));
  const items = new Map(selection.map((n) => [n.id, { ...n, parentId: id }]));
  const badStatus = (s: unknown) =>
    !["idle", "failed", "cancelled", "succeeded"].includes(String(s));
  const invalid =
    selection.length !== ids.length ||
    selection.length > 64 ||
    selection.some(
      (n) =>
        n.parentId ||
        n.locked ||
        !["image", "llm", "processing", "text"].includes(n.type) ||
        (n.type === "processing" && badStatus((n.props as { status?: string }).status)),
    ) ||
    edges.some((e) => !canLink(items.get(e.source), items.get(e.target)));
  if (invalid) {
    notify(
      en()
        ? "Select supported steps with no external links"
        : "请选择支持的节点，并先移除跨框或无效连线",
      true,
    );
    return;
  }
  const center =
    at ?? board.viewport.toWorld({ x: host.clientWidth / 2, y: host.clientHeight / 2 });
  const x = ids.length ? Math.min(...selection.map((n) => n.x)) - pad.left : center.x - 360;
  const y = ids.length ? Math.min(...selection.map((n) => n.y)) - pad.top : center.y - 200;
  board.transaction("Create workflow", () => {
    void board.nodes.create({
      id,
      type: "frame",
      x,
      y,
      name: en() ? "Workflow" : "创作流",
      width: ids.length ? Math.max(...selection.map((n) => n.x + n.width)) - x + pad.right : 720,
      height: ids.length ? Math.max(...selection.map((n) => n.y + n.height)) - y + pad.bottom : 400,
      zIndex: all.reduce((v, n) => Math.min(v, n.zIndex), 0) - 1,
      props: {},
    });
    if (ids.length) board.nodes.reparent(ids, id, { expandContainer: true });
    for (const edge of edges) {
      board.connections.remove(edge.id);
      board.connections.create({ source: edge.source, target: edge.target, kind: "data" });
    }
  });
  engine.commands.focusNodes([id]);
}
export function stepActions(engine: ReadyBoard, id: string, from?: string, at?: Point) {
  const source = from ? engine.board.nodes.get(from) : undefined;
  return [
    ...(!from
      ? [
          {
            label: en() ? "New note" : "新建便签",
            icon: StickyNote,
            run: () => addStep(engine, id, "text", undefined, at),
          },
        ]
      : []),
    ...(source && !["text", "llm"].includes(source.type)
      ? []
      : [
          {
            label: en() ? "LLM Reasoning Node" : "LLM 推理节点",
            icon: MessageSquareText,
            run: () => addStep(engine, id, "llm", from, at),
          },
        ]),
    {
      label: en() ? "Generate" : "生成",
      icon: Sparkles,
      run: () => addStep(engine, id, "processing", from, at),
    },
  ];
}
export function flowMenu(
  engine: ReadyBoard,
  menu: { nodeId?: string; linkFrom?: string; at: Point; quick?: boolean },
) {
  const id = menu.linkFrom ?? menu.nodeId;
  const node = id ? engine.board.nodes.get(id) : undefined;
  if (menu.linkFrom && node?.parentId) return stepActions(engine, node.parentId, node.id, menu.at);
  if (node?.type === "frame") return stepActions(engine, node.id, undefined, menu.at);
  if (node?.parentId) return stepActions(engine, node.parentId, node.id);
  if (id || menu.quick) return;
  return [
    {
      label: en() ? "New workflow frame" : "新建创作流容器",
      icon: Frame,
      run: () => group(engine, [], menu.at),
    },
  ];
}
