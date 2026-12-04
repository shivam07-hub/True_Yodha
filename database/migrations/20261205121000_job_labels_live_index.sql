-- #60: `job_label_crosstab()` read every live row of a 209 MB heap that does not
-- fit Micro's cache: 13.9s cold, 7.3s warm, over the service role's statement
-- timeout (57014 on the first call). The four labels it counts, on live rows
-- only, make it an index-only scan (95% of `jobs` pages are all-visible).

CREATE INDEX IF NOT EXISTS idx_jobs_live_labels
    ON public.jobs (role_function, career_band, role_domain, industry)
    WHERE is_active IS TRUE AND listing_confidence = 'active';
