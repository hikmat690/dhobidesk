CREATE TABLE IF NOT EXISTS shop_registry (
  shop_id TEXT PRIMARY KEY,
  shop_name TEXT NOT NULL,
  area TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS shop_registry_last_seen_idx ON shop_registry(last_seen_at DESC);
