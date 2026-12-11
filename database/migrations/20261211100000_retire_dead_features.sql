-- Retired features, cleared out of the database (2026-12-11). Every object here
-- has no reader or writer left in this repo, the scraper, or any other
-- function, view, trigger or cron job. Rows are archived offline.
--
-- * Diary: no way to write an entry since May (last 2026-05-25). daily_logs,
--   user_milestones, and the public profile's diary count go.
-- * Skill upvotes: the last button left with the phone Collections surface
--   (#73 H5, 2026-12-09). skill_upvotes goes.
-- * Stored copies and onboarding columns, approved to drop (BACKLOG, Shivam
--   2026-10-27 and 2026-11-01/02): mirror_scores.skill_scores,
--   user_skills.proficiency_title, the three singular direction columns on
--   user_profiles, onboarding_complete / career_goal / superpower, and nine
--   user_onboarding_state columns (their status index goes with status).
--   hosted_fit read target_location as a second chance; no profile holds a
--   city its list lacks, so dropping that branch changes no one's matching.
-- * Never used: growth_email_queue, growth_outreach_contacts (0 rows).
-- * One-off repair tables: phantom_scope_repair_20260915,
--   role_merge_verdicts_starved_20260912.
-- * Functions nothing calls: comments_autohide (Comments is gone),
--   count_verify_due and count_priority_verify_due (the verifier moved to its
--   health snapshot), fetch_job_skills_by_job_ids (v2 replaced it),
--   sync_job_verification_interest (no trigger uses it).
--
-- Apply only once the code that stops reading these is live.

BEGIN;

CREATE OR REPLACE FUNCTION private.hosted_fit(p_profile user_profiles, p_city text, p_remote boolean, p_skill_ids integer[], p_kind text, p_min_years numeric)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(p_profile.is_test_account, false) = false
    and case
      when p_kind = 'full_time'
        then coalesce(p_min_years, 0) <= private.person_year_hi(p_profile)
      else lower(coalesce(p_profile.target_seniority, '')) in ('intern', 'entry')
    end
    and (
      p_remote
      or (
        length(trim(coalesce(p_city, ''))) > 0
        and exists (
          select 1 from unnest(coalesce(p_profile.target_locations, '{}')) as t
          where t ilike '%' || trim(p_city) || '%'
        )
      )
    )
    and exists (
      select 1 from public.user_skills us
      where us.user_id = p_profile.id
        and (p_skill_ids is null or us.skill_id = any(p_skill_ids))
    );
$function$;

DROP VIEW public.public_profile_v;
CREATE VIEW public.public_profile_v AS
SELECT up.ninja_name,
       ms.total_score AS mirror_score,
       ms.domain_scores,
       ms.rank_tier AS tier_label,
       (SELECT count(*) FROM public.job_applications WHERE job_applications.user_id = up.id) AS tracker_count
  FROM public.user_profiles up
  LEFT JOIN public.mirror_scores ms ON ms.user_id = up.id
 WHERE up.ninja_name IS NOT NULL;

DROP TABLE public.daily_logs,
           public.user_milestones,
           public.skill_upvotes,
           public.growth_email_queue,
           public.growth_outreach_contacts,
           public.phantom_scope_repair_20260915,
           public.role_merge_verdicts_starved_20260912;

DROP FUNCTION public.comments_autohide(),
              public.count_verify_due(interval),
              public.count_priority_verify_due(interval),
              public.fetch_job_skills_by_job_ids(text[]),
              public.sync_job_verification_interest();

ALTER TABLE public.mirror_scores DROP COLUMN skill_scores;
ALTER TABLE public.user_skills DROP COLUMN proficiency_title;
ALTER TABLE public.user_profiles
  DROP COLUMN target_location,
  DROP COLUMN target_location_country,
  DROP COLUMN target_role_title,
  DROP COLUMN onboarding_complete,
  DROP COLUMN career_goal,
  DROP COLUMN superpower;
ALTER TABLE public.user_onboarding_state
  DROP COLUMN status,
  DROP COLUMN current_stage,
  DROP COLUMN result_seen_at,
  DROP COLUMN score_gap_reviewed_at,
  DROP COLUMN activated_at,
  DROP COLUMN activation_kind,
  DROP COLUMN preview_payload,
  DROP COLUMN description_text,
  DROP COLUMN tailored_cv_created_at;

NOTIFY pgrst, 'reload schema';

COMMIT;
