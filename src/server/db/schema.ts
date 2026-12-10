import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { BoardDocument } from "pixiboardjs/core";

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

export const canvasDocuments = sqliteTable("canvas_documents", {
  canvasId: text("canvas_id")
    .primaryKey()
    .references(() => canvases.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  document: text("document", { mode: "json" }).$type<BoardDocument>().notNull(),
});

export const assetObjects = sqliteTable("asset_objects", {
  hash: text("hash").primaryKey(),
  bytes: blob("bytes", { mode: "buffer" }).notNull(),
});

export const playbooks = sqliteTable("playbooks", {
  id: text("id").primaryKey(),
  record: text("record", { mode: "json" })
    .$type<import("../../shared/playbooks/types.js").PlaybookRecord>()
    .notNull(),
});
export const playbookCache = sqliteTable("playbook_cache", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" })
    .$type<{
      items: import("../../shared/playbooks/types.js").PlaybookRecord[];
      etag?: string;
      syncedAt: number;
    }>()
    .notNull(),
});
export const assetItems = sqliteTable(
  "asset_items",
  {
    id: text("id").primaryKey(),
    objectHash: text("object_hash")
      .notNull()
      .references(() => assetObjects.hash),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    width: real("width"),
    height: real("height"),
    duration: real("duration"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("asset_items_object_hash_idx").on(table.objectHash)],
);

export const assetPreviews = sqliteTable(
  "asset_previews",
  {
    assetId: text("asset_id")
      .notNull()
      .references(() => assetItems.id, { onDelete: "cascade" }),
    key: text("renderer_key").notNull(),
    page: integer("page").notNull(),
    mime: text("mime").notNull(),
    bytes: blob("bytes", { mode: "buffer" }).notNull(),
    metadata: text("metadata", { mode: "json" })
      .$type<import("../../shared/schemas/preview.schema.js").PreviewMeta>()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.assetId, table.key, table.page] })],
);

export const pluginSettings = sqliteTable("plugin_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
