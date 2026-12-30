import { desc, inArray } from "drizzle-orm";
import { active } from "../../../shared/schemas/generation.js";
import type { CanvasDatabase } from "../../db/index.js";
import { jobs } from "../../db/schema.js";

/** Subscribe before reading, so a concurrent commit cannot fall between the read and the wait. */
export class JobUpdates {
  private listeners = new Set<(id: string) => void>();
  private stop = new AbortController();
  notify(id: string) {
    for (const listener of this.listeners) listener(id);
  }
  close() {
    this.stop.abort();
  }
  async poll(db: CanvasDatabase, ids: string[], signal: AbortSignal, seconds: number) {
    const until = Date.now() + seconds * 1000;
    const abort = AbortSignal.any([this.stop.signal, signal]);
    while (true) {
      abort.throwIfAborted();
      let wake!: () => void;
      const changed = new Promise<void>((resolve) => {
        wake = resolve;
      });
      const listener = (id: string) => {
        if (ids.includes(id)) wake();
      };
      this.listeners.add(listener);
      abort.addEventListener("abort", wake, { once: true });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const rows = await db.read((tx) =>
          tx.select({ data: jobs.data }).from(jobs).where(inArray(jobs.id, ids)).all(),
        );
        abort.throwIfAborted();
        const result = ids.map((id) => rows.find((r) => r.data.id === id)?.data);
        const left = until - Date.now();
        if (left <= 0 || result.some((job) => !job || !active(job))) return result;
        timer = setTimeout(wake, left);
        await changed;
      } finally {
        clearTimeout(timer);
        abort.removeEventListener("abort", wake);
        this.listeners.delete(listener);
      }
    }
  }
}

export function jobHistory(db: CanvasDatabase, limit: number) {
  return db.read(async (tx) => {
    const rows = await tx
      .select({ data: jobs.data })
      .from(jobs)
      .orderBy(desc(jobs.created))
      .limit(limit);
    return rows.map((r) => r.data);
  });
}
