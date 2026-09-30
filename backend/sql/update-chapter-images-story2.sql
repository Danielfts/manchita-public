-- Point the story-2 chapters at their own artwork.
--
-- Idempotent: the UPDATE is a no-op once the values already match.
--
--     psql "$DATABASE_URL" -f backend/sql/update-chapter-images-story2.sql
--
-- Story 2 was seeded reusing story 1's landscapes (landscape01..10.png) because
-- no Explora art existed yet. It does now, so each chapter points at the file
-- named for its own global index: chapter 11 -> landscape11.png, and so on, the
-- same numbering the story-2 medals use (Ins-11..20.png).
--
-- Files live in frontend/src/assets/landscapes/ and are resolved by the
-- frontend as `assets/landscapes/` + chapter.image.
--
-- NOTE: landscape15.png (Explora chapter 5, "reto relámpago") is currently a
-- copy of story 1's landscape05.png, standing in until the real art arrives.
-- Replacing it is a file swap — no database or code change needed, because the
-- row already points at landscape15.png.

BEGIN;

UPDATE chapter
SET image = 'landscape' || index || '.png'
WHERE story = 2
  AND deleted_at IS NULL
  AND index BETWEEN 11 AND 20
  AND image IS DISTINCT FROM 'landscape' || index || '.png';

COMMIT;

-- Sanity check: expect landscape01..10 for story 1 and landscape11..20 for
-- story 2, with no gaps.
--   SELECT story, index, short_title, image FROM chapter
--   WHERE deleted_at IS NULL ORDER BY story, index;
