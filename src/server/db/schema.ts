import { blob, index, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

export const canvasImages = sqliteTable(
  "canvas_images",
  {
    id: text("id").primaryKey(),
    canvasId: text("canvas_id")
      .notNull()
      .references(() => canvases.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    bytes: blob("bytes", { mode: "buffer" }).notNull(),
    x: real("x").notNull(),
    y: real("y").notNull(),
    width: real("width").notNull(),
    height: real("height").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("canvas_images_canvas_id_idx").on(table.canvasId)],
);
