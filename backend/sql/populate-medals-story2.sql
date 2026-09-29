-- Seed the medals awarded by Manchita Explora (story 2, chapters 11-20).
--
-- Idempotent: safe to run repeatedly. `medal` has no unique constraint on
-- `name` or `chapter_id`, so ON CONFLICT is unavailable and idempotency comes
-- from WHERE NOT EXISTS instead.
--
-- Run by hand; `synchronize` is off in production and there is no migration
-- runner:
--     psql "$DATABASE_URL" -f backend/sql/populate-medals-story2.sql
--
-- Medal names are taken verbatim from each chapter script's "Insignia" section
-- in backend/chapter-scripts/manchita explora/.
--
-- Icons intentionally reuse the existing Ins-01..10 filenames under
-- frontend/src/assets/medals/ as placeholders, mirroring how
-- populate-chapters.sql reuses landscape01..10.png for story 2. Replacing the
-- artwork is a file swap; no seed or code change is needed.
--
-- NOTE for whoever comes next: story 1's seed (populate_medals.sql) is shifted
-- by one from chapter 6 onward and never inserts 'Ensayista maestro' or
-- 'Pase de Frontera'. That is a known, separate defect and is deliberately NOT
-- touched here, because re-pointing medal.chapter_id would rewrite history for
-- every student already holding those badges.

BEGIN;

INSERT INTO medal (name, chapter_id, icon)
SELECT v.name, c.id, v.icon
FROM (VALUES
  ('Explorador del Propósito',    11, 'Ins-11.png'),
  ('Rastreador Temático',         12, 'Ins-12.png'),
  ('Delimitador Preciso',         13, 'Ins-13.png'),
  ('Arquitecto del Rumbo',        14, 'Ins-14.png'),
  ('Encendedor de Posibilidades', 15, 'Ins-15.png'),
  ('Gestor de Terreno',           16, 'Ins-16.png'),
  ('Reductor Estratégico',        17, 'Ins-17.png'),
  ('Guardián de Saberes',         18, 'Ins-18.png'),
  ('Maestro del Tiempo',          19, 'Ins-19.png'),
  ('Forjador de Propuesta',       20, 'Ins-20.png')
) AS v(name, idx, icon)
JOIN chapter c
  ON c.story = 2
 AND c.index = v.idx
 AND c.deleted_at IS NULL
WHERE NOT EXISTS (
  SELECT 1 FROM medal m
  WHERE m.chapter_id = c.id
    AND m.deleted_at IS NULL
);

COMMIT;

-- Sanity check: expect 20 rows, one medal per chapter, ordered 1..20.
--   SELECT c.story, c.index, c.title, m.name, m.icon
--   FROM medal m
--   JOIN chapter c ON c.id = m.chapter_id
--   WHERE m.deleted_at IS NULL
--   ORDER BY c.story, c.index;
