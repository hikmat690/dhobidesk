CREATE TABLE IF NOT EXISTS shop_accounts (
  shop_id TEXT PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  area TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  subscription_expiry TEXT,
  payment_note TEXT,
  created_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_state (
  shop_id TEXT PRIMARY KEY REFERENCES shop_accounts(shop_id) ON DELETE CASCADE,
  orders_json TEXT NOT NULL DEFAULT '[]',
  rates_json TEXT NOT NULL DEFAULT '{"dress":[],"piece":[]}',
  templates_json TEXT NOT NULL DEFAULT '[]',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ur')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_daily_metrics (
  shop_id TEXT NOT NULL REFERENCES shop_accounts(shop_id) ON DELETE CASCADE,
  date_key TEXT NOT NULL,
  orders_created INTEGER NOT NULL DEFAULT 0,
  whatsapp_clicks INTEGER NOT NULL DEFAULT 0,
  active_pings INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, date_key)
);

CREATE TABLE IF NOT EXISTS sponsors (
  scope_key TEXT PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  sponsor_text TEXT NOT NULL DEFAULT '',
  expiry_date TEXT NOT NULL DEFAULT '',
  payment_note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS shop_accounts_last_active_idx ON shop_accounts(last_active_at DESC);
CREATE INDEX IF NOT EXISTS shop_metrics_date_idx ON shop_daily_metrics(date_key, shop_id);

INSERT OR IGNORE INTO sponsors (scope_key, active, sponsor_text, expiry_date, payment_note, updated_at)
VALUES ('johar-town', 1, 'Al-Noor Optical, Johar Town — Free Eye Test & 15% Off', '2027-01-16', 'JazzCash Rs 4,000 - Paid', datetime('now'));
