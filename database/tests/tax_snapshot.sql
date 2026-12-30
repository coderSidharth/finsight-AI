\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path TO pg_temp;
CREATE TEMP TABLE transactions (id integer PRIMARY KEY, final_tax numeric);
INSERT INTO transactions VALUES (1, 123);
\ir ../migrations/001_tax_snapshot.sql
INSERT INTO transactions VALUES (2, 456, '{"version":"fixture"}');
\ir ../migrations/001_tax_snapshot.sql

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM transactions WHERE id = 1 AND final_tax = 123 AND tax_snapshot IS NULL)
       OR NOT EXISTS (SELECT 1 FROM transactions WHERE id = 2 AND final_tax = 456
                      AND tax_snapshot = '{"version":"fixture"}'::jsonb)
       OR (SELECT count(*) FROM transactions) <> 2 THEN
        RAISE EXCEPTION 'Migration changed legacy or saved estimates';
    END IF;
END $$;
ROLLBACK;
