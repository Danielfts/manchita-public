-- Unlock story 2 for games that finished story 1 before the flag existed.
--
-- Idempotent: only touches games whose unlocked_story2_at is still NULL, so a
-- second run updates 0 rows.
--
--     psql "$DATABASE_URL" -f backend/sql/backfill-story2-unlock.sql
--
-- Why this is needed: `unlocked_story2_at` is written by GameService when a
-- game completes story-1 chapter 10. Games that finished story 1 *before* that
-- code existed never got the flag, and nothing sets it retroactively — so the
-- frontend evaluates `selectedGame.unlockedStory2At != null`, gets false, and
-- shows the Thesina lock screen forever. On the live database this stranded
-- eleven games, including students who finished Manchita Guía with a full
-- journal and 100 points.
--
-- The rule applied here is exactly the rule the code applies today: ten
-- distinct story-1 chapters completed means story 2 is unlocked. Games with a
-- partial story 1 are deliberately left alone.
--
-- Counting DISTINCT chapter index, not rows: the admin "complete all chapters"
-- shortcut can be run repeatedly and leaves duplicate completion rows.
--
-- The timestamp is taken from the game's own updated_at so the record reflects
-- roughly when story 1 was actually finished, rather than when this script ran.
-- `unlocked_story2_at` is `timestamp without time zone`, so the conversion is
-- pinned to America/Bogota, the same zone the Excel reports use.
--
-- RUN backfill-story2-chats.sql AFTERWARDS. That script only provisions story-2
-- chats for games where unlocked_story2_at IS NOT NULL, so it skips every game
-- this one is meant to rescue unless it runs second.

BEGIN;

UPDATE game g
SET unlocked_story2_at = (g.updated_at AT TIME ZONE 'America/Bogota')
WHERE g.deleted_at IS NULL
  AND g.unlocked_story2_at IS NULL
  AND (
    SELECT count(DISTINCT c.index)
    FROM game_chapter_completions x
    JOIN chapter c ON c.id = x.chapter_id
    WHERE x.game_id = g.id
      AND c.story = 1
      AND x.deleted_at IS NULL
  ) = 10;

COMMIT;

-- Sanity check: expect zero rows — no game with story 1 finished should be
-- left locked.
--   SELECT g.id, u.ldap_username, g.points
--   FROM game g JOIN "user" u ON u.id = g.user_id
--   WHERE g.deleted_at IS NULL AND g.unlocked_story2_at IS NULL
--     AND (SELECT count(DISTINCT c.index)
--          FROM game_chapter_completions x JOIN chapter c ON c.id = x.chapter_id
--          WHERE x.game_id = g.id AND c.story = 1 AND x.deleted_at IS NULL) = 10;
