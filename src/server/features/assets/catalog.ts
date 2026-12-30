import { desc, eq } from "drizzle-orm";
import {
  assetItems,
  canvasDocuments,
  canvases,
  canvasImages,
  jobs,
  workflowRuns,
  workflowTemplates,
} from "../../db/schema.js";
import { type AssetTransaction, assetMetadata } from "./storage.js";

export async function assetCatalog(tx: AssetTransaction) {
  const documents = await tx
    .select({ id: canvases.id, name: canvases.name, document: canvasDocuments.document })
    .from(canvases)
    .leftJoin(canvasDocuments, eq(canvasDocuments.canvasId, canvases.id))
    .all();
  const legacy = await tx
    .select({ id: canvasImages.id, canvasId: canvasImages.canvasId })
    .from(canvasImages)
    .all();
  const uses = new Map<string, Array<{ canvasId: string; name: string; count: number }>>();
  for (const canvas of documents) {
    const counts = new Map<string, number>();
    if (canvas.document) {
      for (const node of canvas.document.nodes) {
        const ids = new Set(Object.values(node.assetRefs ?? {}).map((ref) => ref.assetId));
        for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    } else
      for (const image of legacy.filter((row) => row.canvasId === canvas.id))
        counts.set(image.id, 1);
    for (const [id, count] of counts)
      uses.set(id, [...(uses.get(id) ?? []), { canvasId: canvas.id, name: canvas.name, count }]);
  }
  const rows = await tx.select().from(assetItems).orderBy(desc(assetItems.createdAt)).all();
  // Keep input assets and every generation result independently of canvas edits.
  const retained = new Set<string>();
  for (const { graph } of await tx
    .select({ graph: workflowTemplates.graph })
    .from(workflowTemplates)) {
    for (const node of graph.nodes) {
      const id = node.assetRefs?.primary?.assetId;
      if (id) retained.add(id);
    }
  }
  for (const { data } of await tx.select({ data: workflowRuns.data }).from(workflowRuns))
    for (const step of data.steps) if (step.asset) retained.add(step.asset);
  for (const { data } of await tx.select({ data: jobs.data }).from(jobs)) {
    if (!data.flow) continue;
    for (const id of [...(data.assetIds ?? []), ...(data.referenceIds ?? [])]) retained.add(id);
    if (data.assetId) retained.add(data.assetId);
  }
  const seen = new Set<string>();
  let totalBytes = 0;
  const assets = rows.map((row) => {
    if (!seen.has(row.objectHash)) {
      seen.add(row.objectHash);
      totalBytes += row.size;
    }
    return {
      ...assetMetadata(row),
      retained: retained.has(row.id),
      uses: (uses.get(row.id) ?? []).sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name),
      ),
    };
  });
  return { assets, totalBytes };
}
