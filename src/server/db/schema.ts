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
import type { Job, Provider } from "../../shared/schemas/generation.js";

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

export const providers = sqliteTable("generation_providers", {
  id: text("id").primaryKey(),
  config: text("config", { mode: "json" }).$type<Provider>().notNull(),
  secret: text("secret").notNull(),
});
export const jobs = sqliteTable("generation_jobs", {
  id: text("id").primaryKey(),
  created: integer("created").notNull(),
  data: text("data", { mode: "json" }).$type<Job>().notNull(),
  download: text("download"),
});

export const workflowRuns = sqliteTable(
  "workflow_runs",
  {
    id: text("id").primaryKey(),
    canvasId: text("canvas_id").notNull(),
    frameId: text("frame_id").notNull(),
    created: integer("created").notNull(),
    status: text("status").notNull(),
    data: text("data", { mode: "json" })
      .$type<import("../../shared/schemas/workflow.js").Run>()
      .notNull(),
  },
  (table) => [index("workflow_scope_idx").on(table.canvasId, table.frameId, table.created)],
);

export const workflowTemplates = sqliteTable("workflow_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  created: integer("created").notNull(),
  graph: text("graph", { mode: "json" })
    .$type<import("../../shared/board/flow-template.js").TemplateGraph>()
    .notNull(),
});
