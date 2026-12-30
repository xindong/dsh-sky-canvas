import { desc, eq, sql } from "drizzle-orm";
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
  // Return only distinct asset IDs. Never hydrate prompts, outputs or unrelated jobs.
  const refs = await tx
    .selectDistinct({ id: sql<string>`asset_id` })
    .from(sql`(
    SELECT json_extract(n.value,'$.assetRefs.primary.assetId') AS asset_id
    FROM ${workflowTemplates} t, json_each(t.graph,'$.nodes') n
    UNION ALL
    SELECT json_extract(s.value,'$.asset')
    FROM ${workflowRuns} r, json_each(r.data,'$.steps') s
    UNION ALL
    SELECT ref.value
    FROM ${jobs} j, json_each(j.data) field, json_each(
      CASE WHEN field.key = 'assetId' THEN json_array(field.value) ELSE field.value END
    ) ref
    WHERE json_type(j.data,'$.flow')='object' AND field.key IN ('assetIds','referenceIds','assetId')
  )`)
    .where(sql`asset_id IS NOT NULL`);
  const retained = new Set(refs.map((r) => r.id));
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
