-- PostgreSQL. Run against the application's schema before deploying snapshot writes.
-- No default or backfill. Legacy calculations cannot be reliably reconstructed.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tax_snapshot JSONB;
