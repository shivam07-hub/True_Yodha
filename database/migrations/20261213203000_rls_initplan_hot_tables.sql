-- A4: Wrap bare `auth.uid()` in `(select auth.uid())` across the 12 hottest
-- user-scoped and public tables (17 policies) so Postgres evaluates auth identity
-- once per statement (InitPlan) instead of per row (Supabase Advisor auth_rls_initplan).
-- Uses ALTER POLICY in place — zero policy-drop window, additive and reversible.

alter policy "own career stories" on public.career_stories
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

alter policy "own cv points" on public.cv_points
    using ((select auth.uid()) = user_id);

alter policy "own cv versions" on public.cv_versions
    using ((select auth.uid()) = user_id);

alter policy "own applications" on public.job_applications
    using ((select auth.uid()) = user_id);

alter policy "job_feedback_events_own_insert" on public.job_feedback_events
    with check ((select auth.uid()) = user_id);

alter policy "job_feedback_events_own_select" on public.job_feedback_events
    using ((select auth.uid()) = user_id);

alter policy "jobs public read" on public.jobs
    using (public.listing_is_live(jobs.*) or (created_by_user_id = (select auth.uid())));

alter policy "own scores" on public.mirror_scores
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

alter policy "own matches" on public.user_job_matches
    using ((select auth.uid()) = user_id);

alter policy "user_memory_own_delete" on public.user_memory
    using ((select auth.uid()) = user_id);

alter policy "user_memory_own_insert" on public.user_memory
    with check ((select auth.uid()) = user_id);

alter policy "user_memory_own_select" on public.user_memory
    using ((select auth.uid()) = user_id);

alter policy "user_memory_own_update" on public.user_memory
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

alter policy "own notifications read" on public.user_notifications
    using ((select auth.uid()) = user_id);

alter policy "own notifications update" on public.user_notifications
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

alter policy "own profile" on public.user_profiles
    using ((select auth.uid()) = id);

alter policy "own skills" on public.user_skills
    using ((select auth.uid()) = user_id);

notify pgrst, 'reload schema';
