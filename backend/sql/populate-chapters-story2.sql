-- Seed the chapters of Manchita Explora (story 2, chapters 11-20).
--
-- Idempotent: safe to run repeatedly. `chapter` has no unique constraint on
-- (story, index) -- only a primary key on id -- so ON CONFLICT is unavailable
-- and idempotency comes from WHERE NOT EXISTS instead, the same way
-- populate-medals-story2.sql works.
--
-- Run by hand; `synchronize` only ever manages schema, never rows, and there
-- is no migration runner:
--     psql "$DATABASE_URL" -f backend/sql/populate-chapters-story2.sql
--
-- Prefer this over populate-chapters.sql on any database that already has
-- data. That file is a bare INSERT of all twenty rows and will duplicate
-- story 1 if you run it a second time; it is a fresh-install seed only.
--
-- Rows are kept byte-identical to the story-2 half of populate-chapters.sql.
-- Images intentionally reuse landscape01..10.png, and the medal seed reuses
-- Ins-01..10 the same way; replacing the artwork is a file swap.

BEGIN;

-- Guard: refuse to run if story 2 is already seeded under the wrong numbers.
--
-- Journal keys, medal lookups and graph selection are all keyed on the global
-- index, so story 2 must occupy 11-20. A database seeded before commit 84639f4
-- has these chapters at 1-10 instead, colliding with story 1. Inserting on top
-- of that would leave twenty story-2 rows and silently break chapter routing,
-- so stop and let a human decide how to renumber.
DO $$
DECLARE
  misnumbered integer;
BEGIN
  SELECT count(*) INTO misnumbered
  FROM chapter
  WHERE story = 2
    AND deleted_at IS NULL
    AND index NOT BETWEEN 11 AND 20;

  IF misnumbered > 0 THEN
    RAISE EXCEPTION
      'Found % story-2 chapter(s) numbered outside 11-20; refusing to seed. '
      'Renumber them first (story 2 must be 11-20, in script order), then '
      're-run. Inspect with: SELECT id, index, short_title FROM chapter '
      'WHERE story = 2 AND deleted_at IS NULL ORDER BY index;',
      misnumbered;
  END IF;
END $$;

INSERT INTO chapter (index, title, subtitle, short_title, image, story, point_awards)
SELECT v.idx, v.title, v.subtitle, v.short_title, v.image, 2, v.point_awards::jsonb
FROM (VALUES
  (11, 'ingreso a thesina',       NULL::varchar, 'thesina',   'landscape11.png', '[10, 5]'),
  (12, 'cañón de signos',         NULL,          'signos',    'landscape12.png', '[10, 5]'),
  (13, 'páramo de los perdidos',  NULL,          'páramo',    'landscape13.png', '[10, 5]'),
  (14, 'bosque de rumbo',         NULL,          'rumbo',     'landscape14.png', '[10, 5]'),
  (15, 'reto relámpago',          NULL,          'relámpago', 'landscape15.png', '[10, 5]'),
  (16, 'refugio de campo',        NULL,          'refugio',   'landscape16.png', '[10, 5]'),
  (17, 'punto de quiebre',        NULL,          'quiebre',   'landscape17.png', '[10, 5]'),
  (18, 'templo de apanac',        NULL,          'apanac',    'landscape18.png', '[10, 5]'),
  (19, 'sala del tiempo',         NULL,          'tiempo',    'landscape19.png', '[10, 5]'),
  (20, 'bitácora del explorador', NULL,          'bitácora',  'landscape20.png', '[10, 5]')
) AS v(idx, title, subtitle, short_title, image, point_awards)
WHERE NOT EXISTS (
  SELECT 1 FROM chapter c
  WHERE c.story = 2
    AND c.index = v.idx
    AND c.deleted_at IS NULL
);

-- Post-condition: story 2 is exactly chapters 11-20, one row each. Raising
-- here rolls the whole script back, so a surprise (a duplicate from an earlier
-- populate-chapters.sql run, say) leaves the table as it was.
DO $$
DECLARE
  total integer;
BEGIN
  SELECT count(*) INTO total
  FROM chapter
  WHERE story = 2 AND deleted_at IS NULL;

  IF total <> 10 THEN
    RAISE EXCEPTION
      'Expected 10 story-2 chapters after seeding, found %. Rolled back.',
      total;
  END IF;
END $$;

COMMIT;

-- Sanity check: expect 20 rows, stories 1 and 2, indexes 1..20 with no gaps.
--   SELECT story, index, short_title, image
--   FROM chapter
--   WHERE deleted_at IS NULL
--   ORDER BY story, index;
--
-- Run populate-medals-story2.sql next: it joins on (story = 2, index), so it
-- silently seeds nothing if this script has not run.
