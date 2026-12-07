-- TEST FIXTURE ONLY. These two core table definitions were supplied by the user.
-- No production records or credentials are present. This is not a migration.
CREATE TABLE vat_stock (stock_no INTEGER PRIMARY KEY AUTOINCREMENT, car_id TEXT UNIQUE NOT NULL, request_key TEXT UNIQUE, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, completed_at TEXT, snapshot TEXT, synced INTEGER NOT NULL DEFAULT 0, advert_pending INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE vat_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, car_id TEXT NOT NULL, event TEXT NOT NULL, actor TEXT NOT NULL, payload TEXT NOT NULL, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
