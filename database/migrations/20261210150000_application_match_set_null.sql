-- An application outlives the match it came from. user_job_matches CASCADE
-- off jobs, so when unload deletes a closed listing its matches go too, and
-- job_applications.match_id (schema.sql: plain REFERENCES, NO ACTION) would
-- block that delete with 23503. Until now the unload service nulled the
-- pointer in Python before retire_closed_jobs ran, for every archived id,
-- including jobs the RPC then skipped as held or locked. The database now
-- clears the pointer only when the match row actually goes, in the same
-- statement, for every delete path.

BEGIN;

ALTER TABLE public.job_applications
    DROP CONSTRAINT IF EXISTS job_applications_match_id_fkey;

ALTER TABLE public.job_applications
    ADD CONSTRAINT job_applications_match_id_fkey
    FOREIGN KEY (match_id) REFERENCES public.user_job_matches(id)
    ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;
