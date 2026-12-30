import type { BoardDocument, BoardNode, JsonValue } from "pixiboardjs/core";
import { frameBox } from "../../../shared/board/frames.js";
import { createConnectionId, createNodeId } from "../../../shared/board/id.js";
import { FRAME_CONTAINER_PADDING as pad } from "../../../shared/board/node-types.js";
import { documentSchema } from "../../../shared/schemas/document.schema.js";
import { type FlowWrite, writeFlow } from "../../../shared/schemas/flow-tool.js";
import type { CanvasDatabase } from "../../db/index.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { order, reject } from "./compile.js";
import { append, modify } from "./steps.js";
import { isFrameRunning } from "./store.js";
import { Templates } from "./templates.js";

function frameFor(doc: BoardDocument, a: Extract<FlowWrite, { op: "create" | "edit" }>) {
  if (a.op === "edit") {
    const frame = doc.nodes.find((n) => n.id === a.frameId && n.type === "frame");
    if (!frame || frame.locked) reject("frame");
    if (a.name) frame.name = a.name;
    if (a.description !== undefined)
      frame.props = { ...(frame.props as object), description: a.description };
    return frame;
  }
  const frame: BoardNode = {
    id: createNodeId("frame", new Set(doc.nodes.map((n) => n.id))),
    type: "frame",
    typeVersion: 1,
    name: a.name,
    props: { description: a.description ?? "" },
    rotation: 0,
    x: a.x ?? doc.nodes.reduce((r, n) => Math.max(r, n.x + n.width + 96), 80),
    y: a.y ?? 80,
    width: 720,
    height: 400,
    zIndex: doc.nodes.reduce((r, n) => Math.min(r, n.zIndex), 0) - 1,
  };
  doc.nodes.push(frame);
  return frame;
}
function adjust(doc: BoardDocument, frame: BoardNode, layout: boolean) {
  const ordered = order(doc, frame.id);
  const depths = new Map<string, number>(),
    rows = new Map<number, number>();
  for (const { node, inputs } of ordered) {
    if (layout) {
      if (node.locked) reject("locked");
      const depth = inputs.reduce((r, id) => Math.max(r, (depths.get(id) ?? 0) + 1), 0);
      depths.set(node.id, depth);
      node.x = frame.x + pad.left + depth * 392;
      node.y = rows.get(depth) ?? frame.y + pad.top;
      rows.set(depth, node.y + node.height + 56);
    }
  }
  Object.assign(
    frame,
    frameBox(
      frame,
      ordered.map((o) => o.node),
    ),
  );
  return ordered.map((o) => o.node.id);
}

export async function authorFlow(
  db: CanvasDatabase,
  canvasId: string,
  raw: unknown,
  signal: AbortSignal,
) {
  const a = writeFlow.parse(raw);
  signal.throwIfAborted();
  const library = new Templates(db);
  if (a.op === "deploy") return library.expand({ canvasId, id: a.flowId, x: a.x, y: a.y });
  if (a.op === "save")
    return library.save({
      canvasId,
      frameId: a.frameId,
      name: a.name,
      description: a.description,
    });
  return db.write(async (tx) => {
    const doc = await loadDocument(tx, canvasId);
    if (!doc) reject("canvas");
    const frame = frameFor(doc, a);
    if (await isFrameRunning(tx, canvasId, frame.id)) reject("running");
    const children = () => doc.nodes.filter((n) => n.parentId === frame.id);
    const member = (id: string) => children().find((n) => n.id === id) ?? reject("member");
    const edges = (doc.metadata?.connections ?? []) as Array<Record<string, JsonValue>>;
    const removed = new Set<string>();
    if (a.op === "edit") {
      for (const id of a.removeNodeIds) {
        if (member(id).locked) reject("locked");
        removed.add(id);
      }
      for (const e of a.removeConnections) {
        member(e.from);
        member(e.to);
        const i = edges.findIndex((c) => c.source === e.from && c.target === e.to);
        if (i < 0) reject("connection");
        edges.splice(i, 1);
      }
      doc.nodes = doc.nodes.filter((n) => !removed.has(n.id));
      for (const patch of a.updateSteps) await modify(tx, canvasId, member(patch.id), patch);
    }
    const connections = edges.filter(
      (e) => !removed.has(String(e.source)) && !removed.has(String(e.target)),
    );
    const refs = new Map<string, string>();
    const additions = a.op === "create" ? a.steps : a.addSteps;
    const links = a.op === "create" ? a.connections : a.addConnections;
    const taken = new Set(doc.nodes.map((n) => n.id));
    let x = children().reduce((r, n) => Math.max(r, n.x + n.width + 72), frame.x + pad.left);
    for (const step of additions) {
      if (taken.has(step.ref) || refs.has(step.ref) || removed.has(step.ref))
        reject("duplicate_ref");
      const id = createNodeId(step.kind === "generate" ? "processing" : step.kind, taken);
      taken.add(id);
      refs.set(step.ref, id);
      await append(tx, doc, frame, id, step, x);
      x += 392;
      if ("from" in step)
        for (const source of step.from) links.push({ from: source, to: step.ref });
    }
    for (const link of links) {
      const source = member(refs.get(link.from) ?? link.from),
        target = member(refs.get(link.to) ?? link.to);
      if (target.type === "llm" && !["text", "llm"].includes(source.type)) reject("llm_input");
      if (connections.some((e) => e.source === source.id && e.target === target.id))
        reject("duplicate_edge");
      connections.push({
        id: createConnectionId(source.id, target.id),
        source: source.id,
        target: target.id,
        kind: "data",
      });
    }
    doc.metadata = { ...doc.metadata, connections };
    const nodeIds = adjust(doc, frame, a.op === "create" || a.relayout);
    doc.revision++;
    documentSchema.parse(doc);
    signal.throwIfAborted();
    await persistDocument(tx, canvasId, validateDocument(doc));
    signal.throwIfAborted();
    return { frameId: frame.id, nodeIds, refs: Object.fromEntries(refs), revision: doc.revision };
  });
}
