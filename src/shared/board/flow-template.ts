import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { z } from "zod";
import type {
  ExportedTemplate,
  TemplateInfo,
  TemplateSlotSummary,
  TemplateStepSummary,
} from "../schemas/flow-template.js";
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
      if (draft && !draft.playbookIds?.length) delete draft.playbookIds;
      copy.props = draft ? { status: "idle", draft } : { status: "idle" };
      break;
    }
    case "llm": {
      const parsed = llmDraft.parse(props);
      if (!parsed.playbookIds?.length) delete parsed.playbookIds;
      copy.props = { ...parsed, output: "", status: "idle" };
      break;
    }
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
  return { nodes, edges } as { nodes: BoardNode[]; edges: typeof edges; uses?: number };
}
export type TemplateGraph = ReturnType<typeof snapshot>;

export function summarizeTemplateGraph(
  id: string,
  name: string,
  created: number,
  graph: TemplateGraph,
): TemplateInfo {
  const frame = graph.nodes[0];
  const description = String(
    (frame?.props as { description?: string } | undefined)?.description ?? "",
  ).slice(0, 400);
  const children = graph.nodes.slice(1);
  const incoming = new Map<string, string[]>();
  for (const e of graph.edges)
    incoming.set(e.target, [...(incoming.get(e.target) ?? []), e.source]);
  const slots: TemplateSlotSummary[] = [];
  const execs: BoardNode[] = [];
  for (const n of children) {
    if (n.type === "text" || n.type === "image")
      slots.push({ id: n.id, name: n.name?.trim() || n.id, type: n.type });
    else if (n.type === "llm" || n.type === "processing") execs.push(n);
  }
  const settled = new Set(slots.map((s) => s.id));
  const steps: TemplateStepSummary[] = [];
  while (steps.length < execs.length) {
    const next =
      execs.find(
        (n) => !settled.has(n.id) && (incoming.get(n.id) ?? []).every((s) => settled.has(s)),
      ) ?? execs.find((n) => !settled.has(n.id));
    if (!next) break;
    settled.add(next.id);
    steps.push({
      id: next.id,
      name: next.name?.trim() || next.id,
      type: next.type as "llm" | "processing",
      from: incoming.get(next.id) ?? [],
    });
  }
  return {
    id,
    name,
    description,
    created,
    slotCount: slots.length,
    stepCount: steps.length,
    slots,
    steps,
    uses: Number(graph.uses ?? 0),
  };
}

export function toExportedTemplate(
  id: string,
  name: string,
  created: number,
  graph: TemplateGraph,
): ExportedTemplate {
  const summary = summarizeTemplateGraph(id, name, created, graph);
  const frame = graph.nodes[0];
  const iso = new Date(created).toISOString();
  return {
    version: 1,
    ...summary,
    createdAt: iso,
    updatedAt: iso,
    template: {
      version: 1,
      frame: {
        name,
        width: frame?.width ?? 720,
        height: frame?.height ?? 400,
        description: summary.description,
      },
      nodes: graph.nodes.slice(1).map((n) => ({
        id: n.id,
        type: n.type,
        ...(n.name ? { name: n.name } : {}),
        x: Math.round(n.x - (frame?.x ?? 0)),
        y: Math.round(n.y - (frame?.y ?? 0)),
        width: n.width,
        height: n.height,
        props: n.props,
        ...(n.assetRefs ? { assetRefs: n.assetRefs } : {}),
      })),
      connections: graph.edges.map((e) => ({ source: e.source, target: e.target, kind: "data" })),
    },
  };
}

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
