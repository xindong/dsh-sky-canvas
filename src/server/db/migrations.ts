import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import type { CanvasDatabase } from "./index.js";

const migrations = [
  "0000_canvas.sql",
  "0001_images.sql",
  "0002_documents.sql",
  "0003_assets.sql",
  "0004_playbooks.sql",
  "0005_previews.sql",
  "0006_settings.sql",
];

/** Adopt old installations by replaying only the idempotent bootstrap scripts. */
export async function migrateDatabase(db: CanvasDatabase["db"]) {
  await db.run(
    sql.raw("CREATE TABLE IF NOT EXISTS sky_migrations (name TEXT PRIMARY KEY NOT NULL)"),
  );
  for (const name of migrations) {
    const applied = await db.get(sql.raw(`SELECT name FROM sky_migrations WHERE name = '${name}'`));
    if (applied) continue;
    const source = await readFile(
      new URL(
        (import.meta.url.endsWith(".ts") ? "../../../drizzle/" : "../../drizzle/") + name,
        import.meta.url,
      ),
      "utf8",
    );
    await db.transaction(
      async (tx) => {
        for (const statement of source.split("--> statement-breakpoint")) {
          if (statement.trim()) await tx.run(sql.raw(statement));
        }
        await tx.run(sql.raw(`INSERT INTO sky_migrations (name) VALUES ('${name}')`));
      },
      { behavior: "immediate" },
    );
  }
}
