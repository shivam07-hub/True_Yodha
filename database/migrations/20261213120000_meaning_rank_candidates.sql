-- Meaning-rank RPCs for the Pile's Meaning Adapter seam (#75 T3, 2026-12-13).
--
-- 1. `public.meaning_rank_candidates(p_query_embedding text, p_job_ids text[])`:
--    Scores cosine similarity against `private.job_embeddings` (`halfvec(768)`,
--    version `job_search_v1`) strictly over the caller's candidate `job_id`s
--    (e.g. the survivors of `title_scan`), with NO 500-row global cap.
-- 2. `public.meaning_rank_from_anchors(p_anchor_job_ids text[], p_candidate_job_ids text[])`:
--    Builds a normalized centroid vector inside Postgres from `p_anchor_job_ids`
--    (e.g. the top live jobs matching the direction's title phrases — zero
--    label leakage, zero external model call, works 24/7 on Railway in the exact
--    `nomic-embed-text-v1.5` space) and ranks every vectorized candidate in
--    `p_candidate_job_ids` by cosine similarity to that centroid.
--
-- Both are `service_role`-only (worker / replay only; never called on a read path).
--
-- Reverse:
--   drop function if exists public.meaning_rank_from_anchors(text[], text[]);
--   drop function if exists public.meaning_rank_candidates(text, text[]);

begin;

create or replace function public.meaning_rank_candidates(
    p_query_embedding text,
    p_job_ids text[]
)
returns table(job_id text, similarity double precision)
language sql
stable
security definer
set search_path = ''
as $$
  select je.job_id,
         1.0 - (je.embedding operator(public.<=>) p_query_embedding::public.halfvec(768)) as similarity
    from private.job_embeddings je
   where je.job_id = any(coalesce(p_job_ids, array[]::text[]))
     and je.status = 'complete'
     and je.embedding is not null
     and je.version = 'job_search_v1'
   order by je.embedding operator(public.<=>) p_query_embedding::public.halfvec(768), je.job_id;
$$;

revoke all on function public.meaning_rank_candidates(text, text[]) from public, anon, authenticated;
grant execute on function public.meaning_rank_candidates(text, text[]) to service_role;

create or replace function public.meaning_rank_from_anchors(
    p_anchor_job_ids text[],
    p_candidate_job_ids text[]
)
returns table(job_id text, similarity double precision)
language sql
stable
security definer
set search_path = ''
as $$
  with centroid as (
    select public.avg(je.embedding) as vec
      from private.job_embeddings je
     where je.job_id = any(coalesce(p_anchor_job_ids, array[]::text[]))
       and je.status = 'complete'
       and je.embedding is not null
       and je.version = 'job_search_v1'
  )
  select je.job_id,
         1.0 - (je.embedding operator(public.<=>) c.vec) as similarity
    from private.job_embeddings je
    cross join centroid c
   where c.vec is not null
     and je.job_id = any(coalesce(p_candidate_job_ids, array[]::text[]))
     and je.status = 'complete'
     and je.embedding is not null
     and je.version = 'job_search_v1'
   order by je.embedding operator(public.<=>) c.vec, je.job_id;
$$;

revoke all on function public.meaning_rank_from_anchors(text[], text[]) from public, anon, authenticated;
grant execute on function public.meaning_rank_from_anchors(text[], text[]) to service_role;

commit;

notify pgrst, 'reload schema';
