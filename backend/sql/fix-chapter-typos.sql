-- Correct two Spanish typos in the story-1 chapter rows.
--
-- Idempotent: matches on the misspelt text, so a second run updates 0 rows.
--
--     psql "$DATABASE_URL" -f backend/sql/fix-chapter-typos.sql
--
-- Both were seeded from populate-chapters.sql (and populate.sql), which are
-- corrected in the same commit, so a fresh install never needs this script.
-- Existing databases do, because chapter rows are only ever written by hand.
--
-- Chapter titles are student-visible: the title renders in the chapter header
-- on every visit, and the subtitle under it.
--
--   ch6 title     'el pantano de la incción'        -> 'inacción'
--   ch2 subtitle  'escoje tu modalidad de travesia' -> 'escoge' / 'travesía'
--
-- Matching on the exact old string rather than on `index` is deliberate: it
-- cannot touch a row someone has already corrected or reworded, and it cannot
-- hit story 2 (which has no subtitles and different titles).

BEGIN;

UPDATE chapter
SET title = 'el pantano de la inacción'
WHERE title = 'el pantano de la incción';

UPDATE chapter
SET subtitle = 'escoge tu modalidad de travesía'
WHERE subtitle = 'escoje tu modalidad de travesia';

COMMIT;

-- Sanity check: expect zero rows.
--   SELECT index, title, subtitle FROM chapter
--   WHERE deleted_at IS NULL
--     AND (title ILIKE '%incción%' OR subtitle ILIKE '%escoje%'
--          OR subtitle ILIKE '%modalidad de travesia%');
