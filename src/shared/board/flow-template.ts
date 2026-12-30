import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { z } from "zod";
import { flowDraft, llmDraft } from "../schemas/workflow.js";
import { frameLinks } from "./flow-links.js";
import { createConnectionId, createNodeId } from "./id.js";

const frameProps = z.object({ description: z.string().max(8000).default("") });
const mediaProps = z.object({ draft: flowDraft.partial().optional() });
export function freshNode(node: BoardNode): BoardNode {
  const copy = structuredClone(node);
  const primary = copy.assetRefs?.primary;
  delete copy.assetRefs;
  const props = copy.props;
  switch (copy.type) {
    case "frame":
      copy.props = frameProps.parse(props);
      break;
    case "processing": {
      const { draft } = mediaProps.parse(props);
      copy.props = draft ? { status: "idle", draft } : { status: "idle" };
      break;
    }
    case "llm":
      copy.props = { ...llmDraft.parse(props), output: "", status: "idle" };
      break;
    case "image":
      if (!primary) throw Error("image");
      copy.assetRefs = { primary };
      copy.props = z
        .object({
          name: z.string().optional(),
          mimeType: z.string().optional(),
          size: z.number().optional(),
        })
        .parse(props);
      break;
    case "text":
      break;
    default:
      throw Error("unsupported_node");
  }
  return copy;
}

export function snapshot(doc: BoardDocument, id: string) {
  const frame = doc.nodes.find((n) => n.id === id && n.type === "frame");
  const children = doc.nodes.filter((n) => n.parentId === id);
  if (!frame || !children.length || children.length > 64) throw Error("size");
  const nodes = [frame, ...children].map(freshNode);
  const ids = new Set(children.map((n) => n.id));
  if (ids.size !== children.length) throw Error("duplicate_node");
  const edges = frameLinks(doc).filter((e) => ids.has(e.source));
  return { nodes, edges };
}
export type TemplateGraph = ReturnType<typeof snapshot>;
export function instantiate(graph: TemplateGraph, occupied: BoardNode[], x: number, y: number) {
  const taken = new Set([...occupied, ...graph.nodes].map((n) => n.id));
  const ids = new Map<string, string>();
  for (const n of graph.nodes) {
    const id = createNodeId(n.type, taken);
    ids.set(n.id, id);
    taken.add(id);
  }
  function remap(id: string) {
    const next = ids.get(id);
    if (!next) throw Error("missing_node");
    return next;
  }
  const frame = graph.nodes[0];
  const nodes = graph.nodes.map((n) => {
    const copy = freshNode(n);
    copy.id = remap(n.id);
    copy.x += x - frame.x;
    copy.y += y - frame.y;
    if (n.parentId) copy.parentId = remap(n.parentId);
    return copy;
  });
  const connections = graph.edges.map((edge) => {
    const source = remap(edge.source),
      target = remap(edge.target);
    return { source, target, kind: "data", id: createConnectionId(source, target) };
  });
  return { nodes, connections, frameId: nodes[0].id };
}
