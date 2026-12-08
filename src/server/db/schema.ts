import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const canvases = sqliteTable(
  "canvases",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("canvases_name_key_unique").on(table.nameKey)],
);
