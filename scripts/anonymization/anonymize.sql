-- =============================================================================
-- PostgreSQL Data Anonymization Script
-- ISO 27001 Control A.8.33 – Test Information
-- =============================================================================
--
-- PURPOSE:
--   Sanitize PII in a COPY of the production database before use in
--   non-production environments (staging, dev, QA, demo).
--
-- IMPORTANT:
--   This script MUST NEVER be executed against a production database.
--   It is designed to run against an offline copy (restored dump).
--
-- SCHEMA REFERENCE: prisma/schema.prisma
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Guard: abort immediately if connected to a production database.
-- The check inspects the current database name; production databases must
-- not match the 'anon_*' naming convention enforced by the orchestration
-- script.  Adjust the pattern if your naming differs.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF current_database() NOT LIKE 'anon_%' THEN
    RAISE EXCEPTION '[ANONYMIZATION ABORTED] Current database "%" does not '
      'match the expected "anon_*" naming convention. '
      'This script must only run against an anonymization-staging copy.',
      current_database();
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 0. Logging table – keeps an audit trail of every anonymization run.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "_anonymization_log" (
  id         SERIAL PRIMARY KEY,
  run_id     TEXT        NOT NULL,
  table_name TEXT        NOT NULL,
  column_name TEXT       NOT NULL,
  rows_affected BIGINT  NOT NULL DEFAULT 0,
  strategy   TEXT        NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

-- Generate a unique run identifier for this execution.
DO $$
BEGIN
  PERFORM set_config('anon.run_id', gen_random_uuid()::text, true);
END
$$;

-- ---------------------------------------------------------------------------
-- 1. Anonymize "User" table (Prisma model → public."User")
-- ---------------------------------------------------------------------------

-- 1a. email → deterministic pseudonym: user_{id}@test.com
UPDATE "User"
SET "email" = 'user_' || "id" || '@test.com'
WHERE "email" IS NOT NULL;

INSERT INTO "_anonymization_log" (run_id, table_name, column_name, rows_affected, strategy, finished_at)
VALUES (
  current_setting('anon.run_id'),
  'User', 'email',
  (SELECT count(*) FROM "User" WHERE "email" IS NOT NULL),
  'deterministic email: user_{id}@test.com',
  now()
);

-- ---------------------------------------------------------------------------
-- 2. Placeholder: Anonymize "kyc_docs" table (when it exists)
--    Uncomment and adjust when the KYC model is added to the schema.
-- ---------------------------------------------------------------------------
-- UPDATE "kyc_docs"
-- SET "id_number"    = 'REDACTED',
--     "full_name"    = 'KYC User ' || LEFT("id", 8),
--     "date_of_birth" = '1970-01-01'::date
-- WHERE "id_number" IS NOT NULL;
--
-- INSERT INTO "_anonymization_log" (run_id, table_name, column_name, rows_affected, strategy, finished_at)
-- VALUES (
--   current_setting('anon.run_id'),
--   'kyc_docs', 'id_number,full_name,date_of_birth',
--   (SELECT count(*) FROM "kyc_docs"),
--   'redaction + pseudonym + date-flatten',
--   now()
-- );

-- ---------------------------------------------------------------------------
-- 3. Placeholder: Anonymize phone columns (when added)
--    Using partial masking: keep country code, mask the rest.
-- ---------------------------------------------------------------------------
-- UPDATE "User"
-- SET "phone" = LEFT("phone", 4) || '****' || RIGHT("phone", 2)
-- WHERE "phone" IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 5. Summary log entry
-- ---------------------------------------------------------------------------
INSERT INTO "_anonymization_log" (run_id, table_name, column_name, rows_affected, strategy, finished_at)
VALUES (
  current_setting('anon.run_id'),
  '_summary', '_all',
  0,
  'Anonymization run completed successfully',
  now()
);

COMMIT;

-- Print summary
SELECT
  run_id,
  table_name,
  column_name,
  rows_affected,
  strategy,
  finished_at
FROM "_anonymization_log"
WHERE run_id = current_setting('anon.run_id')
ORDER BY id;
