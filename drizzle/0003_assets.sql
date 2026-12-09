CREATE TABLE asset_objects (hash TEXT PRIMARY KEY NOT NULL, bytes BLOB NOT NULL);
--> statement-breakpoint
CREATE TABLE asset_items (
 id TEXT PRIMARY KEY NOT NULL, object_hash TEXT NOT NULL REFERENCES asset_objects(hash),
 kind TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
 width REAL, height REAL, duration REAL, created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX asset_items_object_hash_idx ON asset_items(object_hash);
