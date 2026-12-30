CREATE TABLE IF NOT EXISTS `canvases` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `name_key` text NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `canvases_name_key_unique` ON `canvases` (`name_key`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS canvas_images (
 id TEXT PRIMARY KEY NOT NULL,
 canvas_id TEXT NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 mime TEXT NOT NULL,
 bytes BLOB NOT NULL,
 x REAL NOT NULL,
 y REAL NOT NULL,
 width REAL NOT NULL,
 height REAL NOT NULL,
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS canvas_images_canvas_id_idx ON canvas_images(canvas_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS canvas_documents (
  canvas_id TEXT PRIMARY KEY NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0,
  document TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS asset_objects (hash TEXT PRIMARY KEY NOT NULL, bytes BLOB NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS asset_items (
 id TEXT PRIMARY KEY NOT NULL, object_hash TEXT NOT NULL REFERENCES asset_objects(hash),
 kind TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
 width REAL, height REAL, duration REAL, created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS asset_items_object_hash_idx ON asset_items(object_hash);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS playbooks (id TEXT PRIMARY KEY NOT NULL, record TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS playbook_cache (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS asset_previews (
  asset_id TEXT NOT NULL REFERENCES asset_items(id) ON DELETE CASCADE,
  renderer_key TEXT NOT NULL,
  page INTEGER NOT NULL,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  metadata TEXT NOT NULL,
  PRIMARY KEY (asset_id, renderer_key, page)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS plugin_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS generation_providers (
 id TEXT PRIMARY KEY NOT NULL, config TEXT NOT NULL, secret TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS generation_jobs (
 id TEXT PRIMARY KEY NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL, download TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS workflow_runs (
 id TEXT PRIMARY KEY NOT NULL, canvas_id TEXT NOT NULL, frame_id TEXT NOT NULL,
 created INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS workflow_scope_idx ON workflow_runs(canvas_id,frame_id,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS workflow_templates (
 id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, graph TEXT NOT NULL
);
