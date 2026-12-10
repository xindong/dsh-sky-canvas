import { eq } from "drizzle-orm";
import { createPlaybookId } from "../../../shared/board/id.js";
import { normalizePlaybookKeywords, searchPlaybooks } from "../../../shared/playbooks/search.js";
import {
  BUILTIN_PLAYBOOK_IDS,
  builtinPlaybooks,
  type PlaybookRecord,
} from "../../../shared/playbooks/types.js";
import {
  editPlaybookSchema,
  searchPlaybookSchema,
} from "../../../shared/schemas/playbook.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { playbookCache, playbooks } from "../../db/schema.js";

export class PlaybookStore {
  constructor(readonly database: CanvasDatabase) {}
  async all(): Promise<PlaybookRecord[]> {
    return this.database.read(async (db) => {
      const rows = await db.select().from(playbooks).all();
      const cache = await db
        .select()
        .from(playbookCache)
        .where(eq(playbookCache.key, "official"))
        .get();
      const own = rows
        .filter((r) => r.record.source === "mine")
        .map((r) => r.record)
        .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
      const stats = new Map(rows.map((r) => [r.id, r.record.uses]));
      const official = cache?.value.items ?? builtinPlaybooks();
      return [...own, ...official.map((r) => ({ ...r, uses: stats.get(r.id) ?? 0 }))];
    });
  }
  async catalogInfo() {
    const cache = await this.database.read((db) =>
      db.select().from(playbookCache).where(eq(playbookCache.key, "official")).get(),
    );
    return {
      catalogSource: cache ? ("cloud" as const) : ("fallback" as const),
      ...(cache ? { syncedAt: new Date(cache.value.syncedAt).toISOString() } : {}),
    };
  }
  async search(raw: unknown) {
    const input = searchPlaybookSchema.parse(raw);
    const all = await this.all();
    if (input.ids) {
      const ids = [...new Set(input.ids)];
      const items = ids.flatMap((id) => all.find((r) => r.id === id) ?? []);
      await this.markUsed(items);
      return { ok: true, items, missing: ids.filter((id) => !items.some((r) => r.id === id)) };
    }
    const result = searchPlaybooks(all, input.query, { page: input.page, pageSize: input.limit });
    let chars = 0;
    const used: PlaybookRecord[] = [];
    const results = result.items.map((item) => {
      if (!input.with_body || used.length >= 2 || (input.query?.trim() && item.score < 0.05))
        return item;
      const full = all.find((r) => r.id === item.id);
      if (!full || (used.length && chars + full.body.length > 8000)) return item;
      chars += full.body.length;
      used.push(full);
      return { ...item, body: full.body };
    });
    await this.markUsed(used);
    const { items: _items, ...page } = result;
    return {
      ok: true,
      ...page,
      results,
      ...(input.query?.trim() && (results[0]?.score ?? 0) < 0.05
        ? { noMatch: true, note: "未找到明显匹配的秘籍；可换关键词或省略 query 浏览全部。" }
        : {}),
    };
  }
  async edit(raw: unknown) {
    const input = editPlaybookSchema.parse(raw);
    return this.database.write(async (tx) => {
      const existing = input.id
        ? await tx.select().from(playbooks).where(eq(playbooks.id, input.id)).get()
        : undefined;
      const cloud = await tx
        .select()
        .from(playbookCache)
        .where(eq(playbookCache.key, "official"))
        .get();
      if (input.op !== "create") {
        if (!input.id) throw new Error("修改或删除秘籍需要传 id");
        if (
          BUILTIN_PLAYBOOK_IDS.has(input.id) ||
          cloud?.value.items.some((r) => r.id === input.id) ||
          existing?.record.source === "builtin"
        )
          throw new Error("官方精选秘籍只读，请新建自定义秘籍");
        if (!existing) throw new Error("找不到秘籍：" + input.id);
      }
      if (input.op === "delete") {
        await tx.delete(playbooks).where(eq(playbooks.id, input.id!));
        return { ok: true, deleted: input.id };
      }
      const time = new Date().toISOString();
      const taken = await tx.select({ id: playbooks.id }).from(playbooks).all();
      const record: PlaybookRecord = {
        id:
          input.op === "create" ? createPlaybookId(new Set(taken.map((row) => row.id))) : input.id!,
        name: input.name ?? existing?.record.name ?? "",
        description: input.description?.trim() ?? existing?.record.description ?? "",
        whenToUse: input.whenToUse?.trim() ?? existing?.record.whenToUse ?? "",
        keywords:
          input.keywords === undefined
            ? (existing?.record.keywords ?? [])
            : normalizePlaybookKeywords(input.keywords),
        body: input.body ?? existing?.record.body ?? "",
        source: "mine",
        uses: existing?.record.uses ?? 0,
        createdAt: existing?.record.createdAt ?? time,
        updatedAt: time,
      };
      if (!record.name) throw new Error("秘籍名称不能为空");
      await tx
        .insert(playbooks)
        .values({ id: record.id, record })
        .onConflictDoUpdate({ target: playbooks.id, set: { record } });
      return { ok: true, id: record.id, playbook: record };
    });
  }
  private async markUsed(items: PlaybookRecord[]) {
    if (!items.length) return;
    await this.database.write(async (tx) => {
      for (const item of items) {
        const current = await tx.select().from(playbooks).where(eq(playbooks.id, item.id)).get();
        if (!current && item.source === "mine") continue;
        const record = { ...(current?.record ?? item), uses: (current?.record.uses ?? 0) + 1 };
        await tx
          .insert(playbooks)
          .values({ id: item.id, record })
          .onConflictDoUpdate({ target: playbooks.id, set: { record } });
      }
    });
  }
}
