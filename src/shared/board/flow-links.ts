import type { BoardDocument } from "pixiboardjs/core";
import { z } from "zod";

type Endpoint = { id: string; type: string; parentId?: string };
export const edgeSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  kind: z.string().optional(),
});
export function canLink(a?: Endpoint, b?: Endpoint) {
  if (!a || !b || a.id === b.id || a.type === "frame" || b.type === "frame") return false;
  if (!a.parentId && !b.parentId) return true;
  return a.parentId === b.parentId && ["processing", "llm"].includes(b.type);
}

// Keep ordinary connections compatible. Only a frame's internal data edges can drive execution.
export function frameLinks(doc: BoardDocument) {
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const n of doc.nodes) {
    if (n.parentId !== undefined && (n.type === "frame" || nodes.get(n.parentId)?.type !== "frame"))
      throw Error("invalid_parent");
  }
  if (!doc.nodes.some((n) => n.type === "frame")) return [];
  const links = edgeSchema.array().parse(doc.metadata?.connections ?? []);
  return links.filter((link) => {
    const a = nodes.get(link.source),
      b = nodes.get(link.target);
    if (!a?.parentId && !b?.parentId && a?.type !== "frame" && b?.type !== "frame") return false;
    if (!canLink(a, b)) throw Error("invalid_frame_link");
    return link.kind === "data";
  });
}

/** Workflow steps on the free canvas follow ordinary incoming connections. */
export function scopeLinks(doc: BoardDocument, frameId?: string) {
  if (frameId !== undefined) return frameLinks(doc);
  const roots = new Set(
    doc.nodes.filter((n) => !n.parentId && n.type !== "frame").map((n) => n.id),
  );
  return edgeSchema
    .array()
    .parse(doc.metadata?.connections ?? [])
    .filter((link) => roots.has(link.source) && roots.has(link.target));
}
