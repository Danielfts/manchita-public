-- Schema changes needed by Manchita Explora (story 2).
--
-- Idempotent: safe to run repeatedly.
--
-- Run by hand against any environment where `synchronize` is off (i.e.
-- NODE_ENV=production); development picks these up automatically:
--     psql "$DATABASE_URL" -f backend/sql/story2-schema.sql

BEGIN;

-- Records the first time a game finished chapter 20, mirroring
-- unlocked_story2_at. Nullable: null means Thesina is still in progress.
ALTER TABLE game
  ADD COLUMN IF NOT EXISTS completed_story2_at TIMESTAMP NULL;

COMMIT;
