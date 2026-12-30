import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { z } from "zod";
import { documentSchema } from "../schemas/document.schema.js";
import { freshNode } from "./flow-template.js";
import { createConnectionId } from "./id.js";

const coord = z.number().finite().min(-1e7).max(1e7);
const dim = z.number().finite().positive().max(1e5);
const nodeId = z.string().trim().min(1).max(200);
const nodeTitle = z.string().max(1000).optional();
const rawNodeSchema = z.object({
  id: nodeId,
  type: z.enum(["text", "image", "llm", "processing"]),
  name: nodeTitle,
  x: coord.default(0),
  y: coord.default(0),
  width: dim.default(280),
  height: dim.default(180),
  rotation: z.number().finite().default(0),
  props: z.record(z.string(), z.unknown()).default({}),
  assetRefs: z
    .object({
      primary: z.object({ assetId: nodeId, variant: z.literal("original").default("original") }),
    })
    .partial()
    .optional(),
});
const rawGraphFrameSchema = z.object({
  type: z.literal("frame"),
  name: nodeTitle,
  x: coord,
  y: coord,
  width: dim,
  height: dim,
  rotation: z.number().finite().default(0),
  zIndex: z.number().finite().default(0),
  props: z.record(z.string(), z.unknown()).default({}),
});
const rawEdgeSchema = z.object({ source: nodeId, target: nodeId });
const cindyTemplateSchema = z.object({
  version: z.literal(1).default(1),
  frame: z
    .object({
      name: nodeTitle,
      width: dim.default(720),
      height: dim.default(400),
      description: z.string().max(8000).default(""),
    })
    .default({ width: 720, height: 400, description: "" }),
  nodes: z.array(rawNodeSchema).min(1).max(64),
  connections: z.array(rawEdgeSchema).max(512).default([]),
});
const dshGraphSchema = z.object({
  nodes: z.array(z.record(z.string(), z.unknown())).min(2).max(65),
  edges: z.array(rawEdgeSchema).max(512).default([]),
});

function buildImportedDoc(
  frameId: string,
  frameNode: BoardNode,
  rawChildren: Array<z.infer<typeof rawNodeSchema>>,
  rawEdges: Array<z.infer<typeof rawEdgeSchema>>,
): BoardDocument {
  const children = rawChildren.map((child, idx) => {
    if (child.id === frameId) throw Error("duplicate_node");
    return freshNode({
      id: child.id,
      type: child.type,
      typeVersion: 1,
      parentId: frameId,
      ...(child.name ? { name: child.name } : {}),
      x: child.x,
      y: child.y,
      width: child.width,
      height: child.height,
      rotation: child.rotation,
      zIndex: idx + 1,
      props: child.props as BoardNode["props"],
      ...(child.assetRefs?.primary ? { assetRefs: { primary: child.assetRefs.primary } } : {}),
    });
  });
  const connections = rawEdges.map((e) => ({
    id: createConnectionId(e.source, e.target),
    source: e.source,
    target: e.target,
    kind: "data" as const,
  }));
  const doc: BoardDocument = {
    schemaVersion: 1,
    revision: 1,
    nodes: [frameNode, ...children],
    assets: [],
    metadata: { connections },
  };
  documentSchema.parse(doc);
  return doc;
}

export function parseImportedTemplate(raw: unknown): {
  name: string;
  doc: BoardDocument;
  frameId: string;
} {
  const unpacked =
    raw &&
    typeof raw === "object" &&
    "record" in (raw as Record<string, unknown>) &&
    (raw as { record?: unknown }).record
      ? (raw as { record: unknown }).record
      : raw;
  if (!unpacked || typeof unpacked !== "object") throw Error("invalid_template");
  const rec = unpacked as Record<string, unknown>;
  const frameId = "__import_frame__";

  if (rec.template && typeof rec.template === "object") {
    const tpl = cindyTemplateSchema.parse(rec.template);
    const name =
      String(rec.name ?? tpl.frame.name ?? "")
        .trim()
        .slice(0, 100) || "导入的创作流";
    const description = String(rec.description ?? tpl.frame.description ?? "").slice(0, 400);
    const frameNode = freshNode({
      id: frameId,
      type: "frame",
      typeVersion: 1,
      name,
      x: 0,
      y: 0,
      width: tpl.frame.width,
      height: tpl.frame.height,
      rotation: 0,
      zIndex: 0,
      props: { description },
    });
    return { name, doc: buildImportedDoc(frameId, frameNode, tpl.nodes, tpl.connections), frameId };
  }

  if (rec.graph && typeof rec.graph === "object") {
    const parsed = dshGraphSchema.parse(rec.graph);
    const frameSpec = rawGraphFrameSchema.parse(parsed.nodes[0]);
    const name =
      String(rec.name ?? frameSpec.name ?? "")
        .trim()
        .slice(0, 100) || "导入的创作流";
    const description =
      rec.description !== undefined
        ? String(rec.description).slice(0, 400)
        : String(frameSpec.props.description ?? "").slice(0, 400);
    const frameNode = freshNode({
      id: frameId,
      type: "frame",
      typeVersion: 1,
      name,
      x: frameSpec.x,
      y: frameSpec.y,
      width: frameSpec.width,
      height: frameSpec.height,
      rotation: frameSpec.rotation,
      zIndex: frameSpec.zIndex,
      props: { description },
    });
    const children = parsed.nodes.slice(1).map((n) => rawNodeSchema.parse(n));
    return { name, doc: buildImportedDoc(frameId, frameNode, children, parsed.edges), frameId };
  }

  throw Error("invalid_template");
}
