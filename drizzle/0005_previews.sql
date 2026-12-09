CREATE TABLE asset_previews (
  asset_id TEXT NOT NULL REFERENCES asset_items(id) ON DELETE CASCADE,
  renderer_key TEXT NOT NULL,
  page INTEGER NOT NULL,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  metadata TEXT NOT NULL,
  PRIMARY KEY (asset_id, renderer_key, page)
);
