-- Repair games that unlocked story 2 but have no story-2 chats.
--
-- Idempotent: safe to run repeatedly.
--
--     psql "$DATABASE_URL" -f backend/sql/backfill-story2-chats.sql
--
-- Why this is needed: unlockStory2() used to early-return whenever
-- unlocked_story2_at was already set, so a game that finished chapter 10
-- BEFORE chapters 11-20 existed in the `chapter` table got the timestamp and
-- zero game_chat rows, and nothing would ever create them. The Story 2 stepper
-- then renders with no attempt to open.
--
-- GameService.unlockStory2 is now self-healing, so new occurrences are handled
-- in code; this script fixes games already in that state.

BEGIN;

INSERT INTO game_chat (game_id, chapter_id, thread)
SELECT g.id, c.id, '[]'::json
FROM game g
CROSS JOIN chapter c
WHERE g.unlocked_story2_at IS NOT NULL
  AND g.deleted_at IS NULL
  AND c.story = 2
  AND c.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM game_chat gc
    WHERE gc.game_id = g.id
      AND gc.chapter_id = c.id
      AND gc.deleted_at IS NULL
  );

COMMIT;

-- Sanity check: every unlocked game should report 10 story-2 chats.
--   SELECT g.id, COUNT(gc.id) AS story2_chats
--   FROM game g
--   LEFT JOIN game_chat gc ON gc.game_id = g.id AND gc.deleted_at IS NULL
--   LEFT JOIN chapter c ON c.id = gc.chapter_id AND c.story = 2
--   WHERE g.unlocked_story2_at IS NOT NULL AND g.deleted_at IS NULL
--   GROUP BY g.id;
