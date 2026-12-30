import { eq } from "drizzle-orm";
import { cleanPlaybookIds } from "../../../shared/playbooks/step-prompt.js";
import { builtinPlaybooks, type PlaybookRecord } from "../../../shared/playbooks/types.js";
import { playbookCache, playbooks } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { reject } from "./compile.js";

export async function resolveStepPlaybooks(
  tx: Pick<AssetTransaction, "select">,
  rawIds: unknown,
): Promise<PlaybookRecord[]> {
  if (rawIds === undefined) return [];
  if (!Array.isArray(rawIds) || rawIds.length > 8) reject("playbook");
  const ids = cleanPlaybookIds(rawIds);
  if (!ids.length) return [];
  const rows = await tx.select().from(playbooks).all();
  const cache = await tx
    .select()
    .from(playbookCache)
    .where(eq(playbookCache.key, "official"))
    .get();
  const byId = new Map<string, PlaybookRecord>();
  for (const item of cache?.value.items ?? builtinPlaybooks()) byId.set(item.id, item);
  for (const row of rows) {
    if (row.record.source === "mine" || !byId.has(row.id)) byId.set(row.id, row.record);
  }
  return ids.map((id) => byId.get(id) ?? reject("missing_playbook"));
}
