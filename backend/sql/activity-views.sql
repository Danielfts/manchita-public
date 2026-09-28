-- Migrates the activity tracker from three hard-coded modes to per-view
-- tracking, in place, keeping every row already recorded.
--
-- Idempotent and order-independent on purpose: run it before deploying (when
-- NODE_ENV=production leaves the schema untouched) or after (when
-- NODE_ENV=development has already let `synchronize` add the column with its
-- default). Re-running it is a no-op.
--
--   psql -h "$DB_HOST" -U "$DB_USERNAME" -d "$DB_NAME" -f backend/sql/activity-views.sql

BEGIN;

-- 1. The view column. `app_view`, not `view`, because `view` is reserved in SQL
--    and would need quoting in every ad-hoc query you write against this table.
ALTER TABLE mode_activity_session
  ADD COLUMN IF NOT EXISTS app_view varchar(64) NOT NULL DEFAULT 'UNKNOWN';

-- 2. The old mode column stops being written. It stays, nullable, so the
--    archived values remain readable; the entity still declares it so that
--    `synchronize` does not drop it.
ALTER TABLE mode_activity_session
  ALTER COLUMN mode DROP NOT NULL;

-- 3. Backfill: map each retired mode onto the view that replaced it. Only rows
--    that have not been given a view yet are touched, so re-running is safe.
UPDATE mode_activity_session
SET app_view = CASE mode::text
                 WHEN 'QNA'     THEN 'QNA_CHAT'
                 WHEN 'GUIDE'   THEN 'GUIDE_CHAPTER'
                 WHEN 'EXPLORE' THEN 'EXPLORE_CHAPTER'
                 ELSE 'UNKNOWN'
               END
WHERE app_view = 'UNKNOWN'
  AND mode IS NOT NULL;

-- 4. Index the lookup the tracker performs on every heartbeat: the most recent
--    stretch for one (user, view). Skipped when an index already covers those
--    columns, because `synchronize` creates its own under a hashed name and
--    `IF NOT EXISTS` only compares names, not columns.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE tablename = 'mode_activity_session'
      AND indexdef LIKE '%user_id%'
      AND indexdef LIKE '%app_view%'
  ) THEN
    CREATE INDEX "IDX_mode_activity_session_user_view"
      ON mode_activity_session (user_id, app_view);
  END IF;
END $$;

COMMIT;

-- Sanity check: rows per view, and how much time each holds.
--   SELECT app_view, count(*) AS stretches, sum(total_active_seconds) AS seconds
--   FROM mode_activity_session GROUP BY app_view ORDER BY seconds DESC;
