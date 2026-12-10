-- #68 J1, DECISIONS ENG8: one job, one pass.
--
-- All AI on one job is one charge. The first press on a job that delivers opens
-- a pass (p_price coins, 100 today); each further press on that job is counted
-- on it, up to p_limit (30 today); the next press opens the pass's next
-- generation. A job charged before passes existed (any job-scoped press in
-- coin_ledger) opens its first pass without a debit, on the person's next press:
-- the forward pass, never a backfill.
--
-- settle_job_press locks the person's user_profiles row first, so two doors
-- settling the same job at once open one pass, never two. charge_coins debits
-- on every call and cannot give that guarantee.
--
-- Service-role only, like every coin function (20261203140000). RLS on with no
-- policies: only the backend's service-role client reads or writes passes.
--
-- Rollback: DROP FUNCTION public.unsettle_job_press(uuid, bigint, integer, boolean, text);
--           DROP FUNCTION public.settle_job_press(uuid, text, integer, integer, integer);
--           DROP FUNCTION public.job_press_cost(uuid, text, integer, integer, integer);
--           DROP FUNCTION public.job_paid_before_passes(uuid, text);
--           DROP TABLE public.job_passes;

CREATE TABLE IF NOT EXISTS public.job_passes (
    id          bigserial PRIMARY KEY,
    user_id     uuid        NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    job_id      text        NOT NULL,
    generation  integer     NOT NULL CHECK (generation > 0),
    presses     integer     NOT NULL DEFAULT 0 CHECK (presses >= 0),
    coins       integer     NOT NULL CHECK (coins >= 0),
    opened_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, job_id, generation)
);

ALTER TABLE public.job_passes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_passes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_passes TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.job_passes_id_seq TO service_role;


-- A job this person paid a job-scoped press on before passes existed.
CREATE OR REPLACE FUNCTION public.job_paid_before_passes(p_user_id uuid, p_job_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM   public.coin_ledger
        WHERE  user_id = p_user_id
          AND  delta < 0
          AND  action IN ('cv_weave', 'prep_brief', 'reach_pack', 'filing_answers', 'analyse_job')
          AND  split_part(ref_id, ':', 1) = p_job_id
    );
$function$;


-- What one press of `p_weight` on this job would cost now: 0 when the open pass
-- has room or the job was paid before passes, else the pass price. Reads only.
CREATE OR REPLACE FUNCTION public.job_press_cost(
    p_user_id uuid, p_job_id text, p_weight integer, p_price integer, p_limit integer
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_pass public.job_passes%ROWTYPE;
BEGIN
    SELECT * INTO v_pass
    FROM   public.job_passes
    WHERE  user_id = p_user_id AND job_id = p_job_id
    ORDER  BY generation DESC
    LIMIT  1;

    IF FOUND AND v_pass.presses + p_weight <= p_limit THEN
        RETURN 0;
    END IF;
    IF NOT FOUND AND public.job_paid_before_passes(p_user_id, p_job_id) THEN
        RETURN 0;
    END IF;
    RETURN p_price;
END;
$function$;


-- Settle one delivered press on a job. Returns
--   {pass_id, opened, charged, balance}   balance null when no coins moved
--   {refused: true, balance}              when opening a pass needs coins the person lacks
CREATE OR REPLACE FUNCTION public.settle_job_press(
    p_user_id uuid, p_job_id text, p_weight integer, p_price integer, p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_balance integer;
    v_pass    public.job_passes%ROWTYPE;
    v_found   boolean;
    v_id      bigint;
BEGIN
    -- One person's presses settle one at a time.
    SELECT coin_balance INTO v_balance
    FROM   public.user_profiles
    WHERE  id = p_user_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'settle_job_press: no profile %', p_user_id;
    END IF;

    SELECT * INTO v_pass
    FROM   public.job_passes
    WHERE  user_id = p_user_id AND job_id = p_job_id
    ORDER  BY generation DESC
    LIMIT  1;
    v_found := FOUND;

    IF v_found AND v_pass.presses + p_weight <= p_limit THEN
        UPDATE public.job_passes SET presses = presses + p_weight WHERE id = v_pass.id;
        RETURN jsonb_build_object('pass_id', v_pass.id, 'opened', false, 'charged', 0, 'balance', NULL);
    END IF;

    IF NOT v_found AND public.job_paid_before_passes(p_user_id, p_job_id) THEN
        INSERT INTO public.job_passes (user_id, job_id, generation, presses, coins)
        VALUES (p_user_id, p_job_id, 1, p_weight, 0)
        RETURNING id INTO v_id;
        RETURN jsonb_build_object('pass_id', v_id, 'opened', true, 'charged', 0, 'balance', NULL);
    END IF;

    IF v_balance < p_price THEN
        RETURN jsonb_build_object('refused', true, 'balance', v_balance);
    END IF;

    UPDATE public.user_profiles
    SET    coin_balance = coin_balance - p_price
    WHERE  id = p_user_id
    RETURNING coin_balance INTO v_balance;

    INSERT INTO public.job_passes (user_id, job_id, generation, presses, coins)
    VALUES (p_user_id, p_job_id, COALESCE(v_pass.generation, 0) + 1, p_weight, p_price)
    RETURNING id INTO v_id;

    INSERT INTO public.coin_ledger (user_id, delta, balance_after, action, ref_table, ref_id)
    VALUES (p_user_id, -p_price, v_balance, 'job_pass', 'job_passes', v_id::text);

    RETURN jsonb_build_object('pass_id', v_id, 'opened', true, 'charged', p_price, 'balance', v_balance);
END;
$function$;


-- Undo a settled press whose write failed afterwards. A press that opened a paid
-- pass, with no other press counted on it since, refunds it (refund_coins,
-- idempotent on the pass) and removes the pass; any other press is un-counted.
-- Returns the balance when coins moved, else null.
CREATE OR REPLACE FUNCTION public.unsettle_job_press(
    p_user_id uuid, p_pass_id bigint, p_weight integer, p_opened boolean, p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_pass    public.job_passes%ROWTYPE;
    v_balance integer;
BEGIN
    PERFORM 1 FROM public.user_profiles WHERE id = p_user_id FOR UPDATE;

    SELECT * INTO v_pass FROM public.job_passes WHERE id = p_pass_id AND user_id = p_user_id;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- Refund only when no other press has counted on the pass since.
    IF p_opened AND v_pass.presses <= p_weight THEN
        DELETE FROM public.job_passes WHERE id = p_pass_id;
        IF v_pass.coins > 0 THEN
            v_balance := public.refund_coins(
                p_user_id, v_pass.coins, 'job_pass', p_reason, 'job_passes', p_pass_id::text
            );
            RETURN v_balance;
        END IF;
        RETURN NULL;
    END IF;

    UPDATE public.job_passes SET presses = GREATEST(presses - p_weight, 0) WHERE id = p_pass_id;
    RETURN NULL;
END;
$function$;


REVOKE EXECUTE ON FUNCTION public.job_paid_before_passes(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.job_press_cost(uuid, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.settle_job_press(uuid, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.unsettle_job_press(uuid, bigint, integer, boolean, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.job_paid_before_passes(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.job_press_cost(uuid, text, integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_job_press(uuid, text, integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.unsettle_job_press(uuid, bigint, integer, boolean, text) TO service_role;
