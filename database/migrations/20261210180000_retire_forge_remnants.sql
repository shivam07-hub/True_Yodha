-- The last of Forge. The page went 2026-05-29, its writer 2026-06-10, and
-- forge_sessions on 2026-12-10 (20261210170000). What it left behind:
--
-- * user_skills.forge_sessions_count / total_forge_minutes: Forge's per-skill
--   counters, unwritten since 2026-06-10. The 5 rows still holding a count are
--   archived offline.
-- * practice_saves: the practice queue only Forge read. Its Save button and the
--   skill-upvote side-write leave in the same commit. 18 rows from 5 people,
--   archived offline.
-- * 'forge' as a cv_points / career_stories source: no row uses it (2026-12-10).
--
-- Apply only once the code that stops reading these is live.

BEGIN;

ALTER TABLE public.user_skills
  DROP COLUMN forge_sessions_count,
  DROP COLUMN total_forge_minutes;

DROP TABLE public.practice_saves;

ALTER TABLE public.cv_points DROP CONSTRAINT cv_points_source_check;
ALTER TABLE public.cv_points ADD CONSTRAINT cv_points_source_check
  CHECK (source IN ('migration', 'gap_session', 'manual', 'restructure'));

ALTER TABLE public.career_stories DROP CONSTRAINT career_stories_source_check;
ALTER TABLE public.career_stories ADD CONSTRAINT career_stories_source_check
  CHECK (source IN ('ingest', 'manual', 'distilled'));

NOTIFY pgrst, 'reload schema';

COMMIT;
