-- TEST FIXTURE ONLY. Inferred from repository SQL; not a production migration.
CREATE TABLE vat_stock (
  stock_no INTEGER PRIMARY KEY AUTOINCREMENT,
  car_id TEXT NOT NULL UNIQUE,
  data TEXT NOT NULL,
  request_key TEXT UNIQUE,
  revision INTEGER NOT NULL DEFAULT 1,
  completed_at TEXT,
  snapshot TEXT,
  synced INTEGER NOT NULL DEFAULT 0,
  advert_pending INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE vat_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  car_id TEXT NOT NULL,
  event TEXT NOT NULL,
  actor TEXT NOT NULL,
  payload TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE vat_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO vat_config VALUES ('activated_at', '2026-11-26T00:00:00.000Z');
