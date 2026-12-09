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
