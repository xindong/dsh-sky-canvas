import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import type { CanvasDatabase } from "./index.js";

/** The first release ships a single idempotent schema for both SQLite drivers. */
export async function initializeSchema(db: CanvasDatabase["db"]) {
  const path = import.meta.url.endsWith(".ts")
    ? "../../../drizzle/schema.sql"
    : "../../drizzle/schema.sql";
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  await db.transaction(
    async (tx) => {
      for (const statement of source.split("--> statement-breakpoint")) {
        if (statement.trim()) await tx.run(sql.raw(statement));
      }
    },
    { behavior: "immediate" },
  );
}
