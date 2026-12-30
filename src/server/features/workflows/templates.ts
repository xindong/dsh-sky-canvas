import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import {
  instantiate,
  snapshot,
  summarizeTemplateGraph,
  type TemplateGraph,
  toExportedTemplate,
} from "../../../shared/board/flow-template.js";
import { parseImportedTemplate } from "../../../shared/board/flow-template-import.js";
import { documentSchema } from "../../../shared/schemas/document.schema.js";
import {
  expandTemplate,
  removeTemplate,
  saveTemplate,
  type TemplateInfo,
  templateIdParam,
} from "../../../shared/schemas/flow-template.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, workflowTemplates as table } from "../../db/schema.js";
import { type AssetTransaction, assetRecord } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { FlowError, order, reject } from "./compile.js";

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

export function matchTemplateQuery(info: TemplateInfo, query?: string): boolean {
  const q = query?.trim().toLowerCase() ?? "";
  if (!q) return true;
  return (
    info.name.toLowerCase().includes(q) ||
    info.description.toLowerCase().includes(q) ||
    info.steps.some((s) => s.name.toLowerCase().includes(q))
  );
}

export class Templates {
  constructor(private db: CanvasDatabase) {}
  async list(query?: string): Promise<TemplateInfo[]> {
    const rows = await this.db.read((tx) =>
      tx.select().from(table).orderBy(desc(table.created)).all(),
    );
    return rows
      .map((r) => summarizeTemplateGraph(r.id, r.name, r.created, r.graph))
      .filter((item) => matchTemplateQuery(item, query));
  }
  async export(raw: unknown) {
    const { id } = templateIdParam.parse(raw);
    const item = await this.db.read((tx) => tx.select().from(table).where(eq(table.id, id)).get());
    if (!item) reject("missing_template");
    return toExportedTemplate(item.id, item.name, item.created, item.graph);
  }
  save(raw: unknown) {
    const { canvasId, frameId, name, description } = saveTemplate.parse(raw);
    return this.db.write(async (tx) => {
      const doc = await loadDocument(tx, canvasId);
      if (!doc) reject("canvas");
      order(doc, frameId);
      const graph = snapshot(doc, frameId);
      if (description !== undefined) {
        graph.nodes[0].props = { ...(graph.nodes[0].props as object), description };
      }
      await inputs(tx, graph);
      const finalName = name ?? (graph.nodes[0].name?.trim().slice(0, 100) || "创作流");
      graph.nodes[0].name = finalName;
      const id = randomUUID();
      const created = Date.now();
      await tx.insert(table).values({ id, created, name: finalName, graph });
      return summarizeTemplateGraph(id, finalName, created, graph);
    });
  }
  async import(raw: unknown) {
    let parsed: ReturnType<typeof parseImportedTemplate>;
    try {
      parsed = parseImportedTemplate(raw);
    } catch (e) {
      throw e instanceof FlowError ? e : new FlowError("invalid_template");
    }
    return this.db.write(async (tx) => {
      order(parsed.doc, parsed.frameId);
      const graph = snapshot(parsed.doc, parsed.frameId);
      await inputs(tx, graph);
      const id = randomUUID();
      const created = Date.now();
      await tx.insert(table).values({ id, created, name: parsed.name, graph });
      return summarizeTemplateGraph(id, parsed.name, created, graph);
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
      nodes[0].name = item.name;
      const existing = doc.metadata?.connections ?? [];
      if (!Array.isArray(existing)) reject("connections");
      doc.metadata = { ...doc.metadata, connections: [...existing, ...connections] };
      doc.nodes.push(...nodes);
      doc.assets.push(...assets.filter((a) => !doc.assets.some((r) => r.id === a.id)));
      doc.revision++;
      documentSchema.parse(doc);
      await persistDocument(tx, canvasId, validateDocument(doc));
      const updatedGraph: TemplateGraph = {
        ...item.graph,
        uses: Number(item.graph.uses ?? 0) + 1,
      };
      await tx.update(table).set({ graph: updatedGraph }).where(eq(table.id, id));
      return { frameId, nodeIds: nodes.slice(1).map((n) => n.id), revision: doc.revision };
    });
  }
}
