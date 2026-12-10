-- forge_sessions is retired (Shivam, 2026-12-10). The /forge page went
-- 2026-05-29 and its writer 2026-06-10 (d6713cf9); the last row is from
-- 2026-06-04: 65 rows from 7 people, archived offline before this drop.
-- Practice now lives in the Prep rooms.
--
-- Three readers went with it in the same change: the skill heatmap's
-- "level-up ready" flag, the persona canvas practice line, and the public
-- profile's Practice counter, which read through public_profile_v. A view
-- cannot lose a column through CREATE OR REPLACE, so it is dropped and
-- recreated without forge_sessions_count; Supabase's default privileges
-- give the new view the same grants.

BEGIN;

DROP VIEW public.public_profile_v;

CREATE VIEW public.public_profile_v AS
SELECT up.ninja_name,
       ms.total_score AS mirror_score,
       ms.domain_scores,
       ms.rank_tier AS tier_label,
       (SELECT count(*) FROM public.daily_logs WHERE daily_logs.user_id = up.id) AS diary_count,
       (SELECT count(*) FROM public.job_applications WHERE job_applications.user_id = up.id) AS tracker_count
  FROM public.user_profiles up
  LEFT JOIN public.mirror_scores ms ON ms.user_id = up.id
 WHERE up.ninja_name IS NOT NULL;

DROP TABLE public.forge_sessions;

NOTIFY pgrst, 'reload schema';
COMMIT;
