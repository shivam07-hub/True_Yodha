-- #68 P4: meter job judging at 1 coin per written verdict, floor 0, never twice
-- on a retry, with a daily rolled-up `judged_jobs` ledger row per person.
--
-- Every path that writes a verdict to `user_job_matches` (the /market drain,
-- re-reads, open-a-job, Read more, Myro Search) calls `meter_judged_jobs` with
-- the job ids that received a score and the `eval_context_hash` that produced
-- them. `judged_job_charges` holds (user_id, job_id, eval_context_hash) so a
-- worker retry or a cached-eval upsert never double-charges, while a new CV or
-- direction (new eval_context_hash) meters 1 coin per re-read (#68 Q4).
--
-- Service-role only, like every coin function (20261203140000, 20261210100000).
--
-- Rollback: DROP FUNCTION public.meter_judged_jobs(uuid, text[], text, integer, text);
--           DROP TABLE public.judged_job_charges;

CREATE TABLE IF NOT EXISTS public.judged_job_charges (
    user_id           uuid        NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    job_id            text        NOT NULL,
    eval_context_hash text        NOT NULL DEFAULT '',
    charged_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, job_id, eval_context_hash)
);

ALTER TABLE public.judged_job_charges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.judged_job_charges FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.judged_job_charges TO service_role;


-- Debit `p_price` (1) per fresh (user_id, job_id, eval_context_hash) verdict,
-- floored at 0 (never negative), rolling up into one `coin_ledger` row per
-- person per IST day (`action = 'judged_jobs'`, `ref_table = 'judged_day'`,
-- `ref_id = 'YYYY-MM-DD'`).
CREATE OR REPLACE FUNCTION public.meter_judged_jobs(
    p_user_id  uuid,
    p_job_ids  text[],
    p_eval_ctx text    DEFAULT '',
    p_price    integer DEFAULT 1,
    p_day      text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_balance   integer;
    v_ctx       text    := COALESCE(p_eval_ctx, '');
    v_price     integer := GREATEST(COALESCE(p_price, 1), 1);
    v_day       text    := COALESCE(NULLIF(p_day, ''), to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD'));
    v_fresh     integer := 0;
    v_debit     integer := 0;
    v_ledger_id bigint;
BEGIN
    SELECT coin_balance INTO v_balance
    FROM   public.user_profiles
    WHERE  id = p_user_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'meter_judged_jobs: no profile %', p_user_id;
    END IF;

    IF p_job_ids IS NULL OR array_length(p_job_ids, 1) IS NULL THEN
        RETURN jsonb_build_object('charged_jobs', 0, 'debited', 0, 'balance', v_balance);
    END IF;

    INSERT INTO public.judged_job_charges (user_id, job_id, eval_context_hash)
    SELECT DISTINCT p_user_id, trim(jid), v_ctx
    FROM   unnest(p_job_ids) AS jid
    WHERE  jid IS NOT NULL AND trim(jid) <> ''
    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_fresh = ROW_COUNT;

    IF v_fresh = 0 THEN
        RETURN jsonb_build_object('charged_jobs', 0, 'debited', 0, 'balance', v_balance);
    END IF;

    -- Floor 0 (#68 Q6): never push a balance negative.
    v_debit := LEAST(GREATEST(v_balance, 0), v_fresh * v_price);

    IF v_debit = 0 THEN
        RETURN jsonb_build_object('charged_jobs', 0, 'debited', 0, 'balance', v_balance);
    END IF;

    UPDATE public.user_profiles
    SET    coin_balance = coin_balance - v_debit
    WHERE  id = p_user_id
    RETURNING coin_balance INTO v_balance;

    SELECT id INTO v_ledger_id
    FROM   public.coin_ledger
    WHERE  user_id   = p_user_id
      AND  action    = 'judged_jobs'
      AND  ref_table = 'judged_day'
      AND  ref_id    = v_day
    ORDER  BY id DESC
    LIMIT  1;

    IF v_ledger_id IS NOT NULL THEN
        UPDATE public.coin_ledger
        SET    delta         = delta - v_debit,
               balance_after = v_balance,
               created_at    = now()
        WHERE  id = v_ledger_id;
    ELSE
        INSERT INTO public.coin_ledger (user_id, delta, balance_after, action, ref_table, ref_id)
        VALUES (p_user_id, -v_debit, v_balance, 'judged_jobs', 'judged_day', v_day);
    END IF;

    RETURN jsonb_build_object('charged_jobs', v_fresh, 'debited', v_debit, 'balance', v_balance);
END;
$function$;


REVOKE EXECUTE ON FUNCTION public.meter_judged_jobs(uuid, text[], text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meter_judged_jobs(uuid, text[], text, integer, text) TO service_role;

NOTIFY pgrst, 'reload schema';
