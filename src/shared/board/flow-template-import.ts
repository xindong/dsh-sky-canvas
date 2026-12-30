import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { z } from "zod";
import { freshNode } from "./flow-template.js";
import { createConnectionId } from "./id.js";

const coord = z.number().finite().min(-1e7).max(1e7);
const dim = z.number().finite().min(20).max(1e5);
const nodeId = z.string().trim().min(1).max(200);
const rawNodeSchema = z.object({
  id: nodeId,
  type: z.enum(["text", "image", "llm", "processing"]),
  name: z.string().max(160).optional(),
  x: coord.default(0),
  y: coord.default(0),
  width: dim.default(280),
  height: dim.default(180),
  props: z.record(z.string(), z.unknown()).default({}),
  assetRefs: z
    .object({
      primary: z.object({ assetId: nodeId, variant: z.literal("original").default("original") }),
    })
    .partial()
    .optional(),
});
const rawEdgeSchema = z.object({ source: nodeId, target: nodeId });
const cindyTemplateSchema = z.object({
  version: z.literal(1).default(1),
  frame: z
    .object({
      name: z.string().max(160).optional(),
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
    const frameNode: BoardNode = freshNode({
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
    const children = tpl.nodes.map((n, idx) => {
      if (n.id === frameId) throw Error("duplicate_node");
      return freshNode({
        id: n.id,
        type: n.type,
        typeVersion: 1,
        parentId: frameId,
        ...(n.name ? { name: n.name } : {}),
        x: n.x,
        y: n.y,
        width: n.width,
        height: n.height,
        rotation: 0,
        zIndex: idx + 1,
        props: n.props as BoardNode["props"],
        ...(n.assetRefs?.primary ? { assetRefs: { primary: n.assetRefs.primary } } : {}),
      });
    });
    const connections = tpl.connections.map((e) => ({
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
    return { name, doc, frameId };
  }

  if (rec.graph && typeof rec.graph === "object") {
    const parsed = dshGraphSchema.parse(rec.graph);
    const rawFrame = parsed.nodes[0];
    if (rawFrame.type !== "frame") throw Error("frame");
    const name =
      String(rec.name ?? rawFrame.name ?? "")
        .trim()
        .slice(0, 100) || "导入的创作流";
    const description =
      rec.description !== undefined
        ? String(rec.description).slice(0, 400)
        : String(
            (rawFrame.props as { description?: unknown } | undefined)?.description ?? "",
          ).slice(0, 400);
    const frameNode = freshNode({
      ...(rawFrame as unknown as BoardNode),
      id: frameId,
      type: "frame",
      typeVersion: 1,
      name,
      props: { description },
    });
    delete frameNode.parentId;
    const children = parsed.nodes.slice(1).map((rawChild, idx) => {
      const child = rawNodeSchema.parse(rawChild);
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
        rotation: 0,
        zIndex: idx + 1,
        props: child.props as BoardNode["props"],
        ...(child.assetRefs?.primary ? { assetRefs: { primary: child.assetRefs.primary } } : {}),
      });
    });
    const connections = parsed.edges.map((e) => ({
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
    return { name, doc, frameId };
  }

  throw Error("invalid_template");
}
