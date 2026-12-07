-- Additive private D1 migration. No real vehicles, dates, prices or reviews are inserted.
-- Review evidence proves only a disposal before VAT registration; it never completes
-- or exempts a subsequent sale from the stock-book completion checks.
CREATE TABLE IF NOT EXISTS vat_historical_sales (
  car_id TEXT PRIMARY KEY NOT NULL,
  review_id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  sale_date TEXT NOT NULL CHECK (
    length(sale_date) = 10
    AND sale_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    AND date(sale_date, '+0 days') IS NOT NULL
    AND date(sale_date, '+0 days') = sale_date
    AND sale_date < '2026-11-01'
  ),
  evidence TEXT NOT NULL CHECK (length(trim(evidence)) BETWEEN 1 AND 4000),
  confirmed INTEGER NOT NULL CHECK (confirmed = 1),
  identity_json TEXT NOT NULL CHECK (json_valid(identity_json)),
  identity_key TEXT NOT NULL,
  actor TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT,
  revocation_reason TEXT,
  CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL
        AND length(trim(revocation_reason)) BETWEEN 1 AND 4000)
  )
);

-- Generation changes prevent a review based on an old Sold snapshot from being
-- committed while a status change reopens the vehicle. This contains no finances.
CREATE TABLE IF NOT EXISTS vat_historical_guards (
  car_id TEXT PRIMARY KEY NOT NULL,
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  reopening INTEGER NOT NULL DEFAULT 0 CHECK (reopening IN (0, 1))
);
