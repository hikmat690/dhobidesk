CREATE TABLE IF NOT EXISTS cities (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS areas (
  slug TEXT PRIMARY KEY,
  city_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS areas_city_slug_idx ON areas(city_slug, name);

ALTER TABLE shop_accounts ADD COLUMN city_slug TEXT;
ALTER TABLE shop_accounts ADD COLUMN area_slug TEXT;
ALTER TABLE shop_accounts ADD COLUMN custom_area TEXT;

CREATE TABLE sponsors_v4 (
  scope TEXT NOT NULL CHECK (scope IN ('area', 'city', 'national')),
  scope_key TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  sponsor_text TEXT NOT NULL DEFAULT '',
  expiry_date TEXT NOT NULL DEFAULT '',
  payment_note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope, scope_key)
);

INSERT INTO sponsors_v4 (scope, scope_key, active, sponsor_text, expiry_date, payment_note, updated_at)
SELECT 'area', scope_key, active, sponsor_text, expiry_date, payment_note, updated_at FROM sponsors;

DROP TABLE sponsors;
ALTER TABLE sponsors_v4 RENAME TO sponsors;
