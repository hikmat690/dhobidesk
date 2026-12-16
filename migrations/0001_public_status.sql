CREATE TABLE IF NOT EXISTS public_status (
  shop_id TEXT PRIMARY KEY,
  write_key_hash TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS public_status_updated_at_idx ON public_status(updated_at);
