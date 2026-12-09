import { eq } from "drizzle-orm";
import { validateCloudPlaybookBundle } from "../../../shared/playbooks/cloud.js";
import { PLAYBOOK_CLOUD_SYNC_TTL_MS, PLAYBOOK_CLOUD_URL } from "../../../shared/playbooks/types.js";
import type { CanvasDatabase } from "../../db/index.js";
import { playbookCache } from "../../db/schema.js";

/** Network is always outside the database queue; failures retain the last validated bundle. */
export class PlaybookSync {
  private inflight?: Promise<{ status: string; message?: string }>;
  private readonly controller = new AbortController();
  private stopped = false;
  private failures = 0;
  private retryAt = 0;
  constructor(
    private database: CanvasDatabase,
    private fetcher = fetch,
    private now = Date.now,
  ) {}
  async dispose() {
    this.stopped = true;
    this.controller.abort();
    await this.inflight;
  }
  sync(force = false) {
    if (this.stopped) return Promise.resolve({ status: "error", message: "Plugin unloaded" });
    if (this.inflight) return this.inflight;
    this.inflight = this.run(force)
      .catch((cause: unknown) => ({ status: "error", message: String(cause) }))
      .finally(() => {
        this.inflight = undefined;
      });
    return this.inflight;
  }
  private async run(force: boolean) {
    const cached = await this.database.read((db) =>
      db.select().from(playbookCache).where(eq(playbookCache.key, "official")).get(),
    );
    if (
      !force &&
      (this.retryAt > this.now() ||
        (cached && this.now() - cached.value.syncedAt < PLAYBOOK_CLOUD_SYNC_TTL_MS))
    )
      return { status: "fresh" };
    try {
      const response = await this.fetcher(PLAYBOOK_CLOUD_URL, {
        headers: cached?.value.etag ? { "If-None-Match": cached.value.etag } : {},
        signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(10_000)]),
      });
      let value = cached?.value;
      if (response.status !== 304) {
        if (!response.ok) throw new Error("Cloud HTTP " + response.status);
        const reader = response.body?.getReader();
        if (!reader) throw new Error("Empty bundle");
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            size += part.value.length;
            if (size > 4 * 1024 * 1024) throw new Error("Cloud bundle too large");
            chunks.push(part.value);
          }
        } finally {
          await reader.cancel();
        }
        const parsed = validateCloudPlaybookBundle(
          JSON.parse(Buffer.concat(chunks).toString("utf8")),
        );
        if (!parsed.ok) throw new Error(parsed.error);
        value = {
          items: parsed.bundle.items.map((r) => ({
            ...r,
            keywords: [...r.keywords],
            source: "builtin" as const,
            uses: 0,
          })),
          etag: response.headers.get("etag") ?? undefined,
          syncedAt: this.now(),
        };
      }
      if (!value) throw new Error("304 without cached bundle");
      value = { ...value, syncedAt: this.now() };
      await this.database.write(async (tx) => {
        await tx
          .insert(playbookCache)
          .values({ key: "official", value: value! })
          .onConflictDoUpdate({ target: playbookCache.key, set: { value: value! } });
      });
      this.failures = 0;
      this.retryAt = 0;
      return { status: response.status === 304 ? "not_modified" : "updated" };
    } catch (cause) {
      this.retryAt = this.now() + [300_000, 900_000, 3_600_000][Math.min(this.failures++, 2)];
      return { status: "error", message: String(cause) };
    }
  }
}
