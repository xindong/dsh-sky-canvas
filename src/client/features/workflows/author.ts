import { Frame, MessageSquareText, Sparkles, StickyNote } from "lucide-react";
import type { PixiBoard } from "pixiboardjs";
import { canLink } from "../../../shared/board/flow-links.ts";
import { createNodeId } from "../../../shared/board/id.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { notify } from "../canvases/feedback.ts";
import { en } from "../generation/common.ts";

type Point = { x: number; y: number };
export function nextPosition(board: PixiBoard, frameId: string) {
  const frame = board.nodes.get(frameId);
  if (frame?.type !== "frame") throw Error("frame");
  const children = board.nodes.childrenOf(frameId);
  return {
    x: children.reduce((r, n) => Math.max(r, n.x + n.width + 72), frame.x + 32),
    y: frame.y + 72,
  };
}
export function addStep(
  engine: ReadyBoard,
  parentId: string,
  type: "text" | "processing" | "llm",
  from?: string,
  at?: Point,
) {
  const { board } = engine;
  const pos = nextPosition(board, parentId);
  const id = createNodeId(type, new Set(board.nodes.list().map((n) => n.id)));
  const name =
    type === "llm"
      ? "LLM"
      : type === "text"
        ? en()
          ? "Note"
          : "便签"
        : en()
          ? "Generate"
          : "生成";
  if (from && !canLink(board.nodes.get(from), { type, id, parentId })) return;
  board.transaction("Add workflow step", () => {
    void board.nodes.create({
      id,
      type,
      parentId,
      name,
      x: at ? at.x - 140 : pos.x,
      y: at ? at.y - 90 : pos.y,
      width: type === "processing" ? 320 : 280,
      height: type === "processing" ? 240 : 180,
      props:
        type === "text"
          ? { text: "", variant: "note", tone: "yellow", autoFit: true }
          : type === "llm"
            ? { prompt: "", status: "idle", outputFormat: "text" }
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
  if (
    selection.length !== ids.length ||
    selection.length > 64 ||
    selection.some(
      (n) =>
        n.parentId ||
        n.locked ||
        !["image", "llm", "processing", "text"].includes(n.type) ||
        (n.type === "processing" &&
          !["idle", "failed", "cancelled", "succeeded"].includes(
            String((n.props as { status?: string }).status),
          )),
    ) ||
    edges.some((e) => !canLink(items.get(e.source), items.get(e.target)))
  ) {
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
  const x = ids.length ? Math.min(...selection.map((n) => n.x)) - 32 : center.x - 370;
  const y = ids.length ? Math.min(...selection.map((n) => n.y)) - 72 : center.y - 190;
  board.transaction("Create workflow", () => {
    void board.nodes.create({
      id,
      type: "frame",
      x,
      y,
      name: en() ? "Workflow" : "创作流",
      width: ids.length ? Math.max(...selection.map((n) => n.x + n.width)) - x + 32 : 740,
      height: ids.length ? Math.max(...selection.map((n) => n.y + n.height)) - y + 32 : 380,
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
            label: en() ? "LLM step" : "LLM 推理节点",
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
  const { board } = engine;
  const id = menu.linkFrom ?? menu.nodeId;
  const node = id ? board.nodes.get(id) : undefined;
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
