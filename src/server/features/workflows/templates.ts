import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { instantiate, snapshot, type TemplateGraph } from "../../../shared/board/flow-template.js";
import { documentSchema } from "../../../shared/schemas/document.schema.js";
import {
  expandTemplate,
  removeTemplate,
  saveTemplate,
} from "../../../shared/schemas/flow-template.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, workflowTemplates as table } from "../../db/schema.js";
import { type AssetTransaction, assetRecord } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { order, reject } from "./compile.js";

async function inputs(tx: AssetTransaction, graph: TemplateGraph) {
  const assets = new Map<string, ReturnType<typeof assetRecord>>();
  for (const n of graph.nodes) {
    const id = n.assetRefs?.primary?.assetId;
    if (!id || assets.has(id)) continue;
    const row = await tx.select().from(assetItems).where(eq(assetItems.id, id)).get();
    if (row?.kind !== "image") reject("missing_image");
    assets.set(id, assetRecord(row));
  }
  return [...assets.values()];
}
export class Templates {
  constructor(private db: CanvasDatabase) {}
  list() {
    return this.db.read((tx) =>
      tx
        .select({ id: table.id, name: table.name, created: table.created })
        .from(table)
        .orderBy(desc(table.created))
        .all(),
    );
  }
  save(raw: unknown) {
    const { canvasId, frameId, name } = saveTemplate.parse(raw);
    return this.db.write(async (tx) => {
      const doc = await loadDocument(tx, canvasId);
      if (!doc) reject("canvas");
      order(doc, frameId);
      const graph = snapshot(doc, frameId);
      await inputs(tx, graph);
      const info = {
        id: randomUUID(),
        created: Date.now(),
        name: name ?? (graph.nodes[0].name?.trim().slice(0, 100) || "创作流"),
      };
      await tx.insert(table).values({ ...info, graph });
      return info;
    });
  }
  remove(raw: unknown) {
    const { id } = removeTemplate.parse(raw);
    return this.db.write(async (tx) => {
      const deleted = await tx.delete(table).where(eq(table.id, id)).returning({ id: table.id });
      if (!deleted.length) reject("missing_template");
      return { id };
    });
  }
  expand(raw: unknown) {
    const { id, canvasId, x, y } = expandTemplate.parse(raw);
    return this.db.write(async (tx) => {
      const doc = await loadDocument(tx, canvasId);
      if (!doc) reject("canvas");
      const item = await tx.select().from(table).where(eq(table.id, id)).get();
      if (!item) reject("missing_template");
      const assets = await inputs(tx, item.graph);
      const left = x ?? doc.nodes.reduce((m, n) => Math.max(m, n.x + n.width + 96), 80);
      const { nodes, connections, frameId } = instantiate(item.graph, doc.nodes, left, y ?? 80);
      const existing = doc.metadata?.connections ?? [];
      if (!Array.isArray(existing)) reject("connections");
      doc.metadata = { ...doc.metadata, connections: [...existing, ...connections] };
      doc.nodes.push(...nodes);
      doc.assets.push(...assets.filter((a) => !doc.assets.some((r) => r.id === a.id)));
      doc.revision++;
      documentSchema.parse(doc);
      await persistDocument(tx, canvasId, validateDocument(doc));
      return { frameId, nodeIds: nodes.slice(1).map((n) => n.id), revision: doc.revision };
    });
  }
}
