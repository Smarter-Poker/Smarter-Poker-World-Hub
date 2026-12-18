-- ═══════════════════════════════════════════════════════════════════════
-- 20261217224820_trivia_free_entry_one_per_identity.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (money: who receives a treasury-funded free entry)
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-17 16:40 CT
-- AFFECTS:     trivia_pvp_first_match_free_eligible_v1, trivia_nightly_first_entry_free_eligible_v1,
--              trivia_ledger_first_pvp_free_entry, trivia_ledger_first_nightly_free_entry,
--              trivia_pvp_quote_v3; new trivia_free_entry_identity_v1, trivia_free_entry_identity_lock_v1,
--              trivia_pvp_first_match_free_base_v1, trivia_pvp_first_match_free_reason_v1
-- IRREVERSIBLE: no (re-create the five replaced bodies from their pinned pre-flight md5s)
--
-- WHY:
--   First Match Free and First Nightly Free asked only for an account older
--   than 24 hours, so one person could collect each freebie again on every new
--   account. The signup promo and referrals already solve this with a verified
--   phone and the device history; Trivia did not use it.
--
-- HOW:
--   * Both free entries now need a verified phone, and are refused when another
--     account on the same phone or a shared device already holds that free entry.
--   * Both grant paths take a per-phone transaction lock before the final check,
--     so two accounts on one phone cannot both pass before either grant is written.
--   * The quote says "phone_required" to an account that only lacks the phone, so
--     the screen can show how to qualify instead of hiding the offer.
--   Rehearsed on production in a rolled-back transaction first: 6,498 accounts
--   met the old rule; 61 (verified phone) still qualify; 6,437 are shown the
--   confirm-phone step. No grant had been issued, so nobody loses anything held.
-- INSTALLED: 2026-12-17 22:48 UTC as 20261217224820; the post-check pins every
--   resulting definition by md5.
-- ═══════════════════════════════════════════════════════════════════════

DO $mig$
DECLARE d text; n text; v record;
BEGIN
    FOR v IN SELECT * FROM (VALUES
        ('public.trivia_pvp_first_match_free_eligible_v1(uuid, uuid)', 'e745840713da618b34f94415b00d99d0'),
        ('public.trivia_nightly_first_entry_free_eligible_v1(uuid)', '3f66ebfff517dab8c382ebb5662c979f'),
        ('public.trivia_ledger_first_pvp_free_entry(text, uuid, uuid, integer)', 'b1f840ceb3de0788f7d8a58bc04477d8'),
        ('public.trivia_ledger_first_nightly_free_entry(text, uuid, uuid, integer)', 'c5b607bf7c8a418c2c78316c3a69fd91'),
        ('public.trivia_pvp_quote_v3(uuid)', 'a6161c53d8f61a03fca3794f15844fb2')) AS x(sig, want)
    LOOP
        IF md5(pg_get_functiondef(v.sig::regprocedure)) IS DISTINCT FROM v.want THEN
            RAISE EXCEPTION 'pre-flight failed: % definition changed since this migration was written', v.sig;
        END IF;
    END LOOP;
    IF to_regprocedure('public.trivia_free_entry_identity_v1(uuid, text)') IS NOT NULL
       OR to_regprocedure('public.trivia_free_entry_identity_lock_v1(uuid)') IS NOT NULL
       OR to_regprocedure('public.trivia_pvp_first_match_free_base_v1(uuid, uuid)') IS NOT NULL
       OR to_regprocedure('public.trivia_pvp_first_match_free_reason_v1(uuid)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: a function this migration creates already exists';
    END IF;
END
$mig$;

-- New: one identity rule for every free Trivia entry. The platform's signup
-- promo and referral rule: a verified phone, and no other account on the same
-- phone or a shared device already holds the same free entry.
CREATE FUNCTION public.trivia_free_entry_identity_v1(p_user_id uuid, p_program text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    WITH me AS (
        SELECT v.phone_hash FROM public.ca_signup_promo_verified_phones v WHERE v.user_id = p_user_id
    ),
    my_devices AS (
        SELECT DISTINCT lower(d.device_id) AS device_id
          FROM public.anti_cheat_device_sightings d
         WHERE d.user_id = p_user_id AND d.device_id IS NOT NULL AND btrim(d.device_id) <> ''
    ),
    holders AS (
        SELECT g.user_id FROM public.trivia_pvp_first_match_grants g WHERE p_program = 'pvp'
        UNION ALL
        SELECT g.user_id FROM public.trivia_nightly_first_entry_grants g WHERE p_program = 'nightly'
    )
    SELECT CASE
        WHEN p_program NOT IN ('pvp', 'nightly') THEN 'invalid_program'
        WHEN NOT EXISTS (SELECT 1 FROM me) THEN 'phone_required'
        WHEN EXISTS (SELECT 1 FROM holders h
                       JOIN public.ca_signup_promo_verified_phones v ON v.user_id = h.user_id
                      WHERE h.user_id <> p_user_id AND v.phone_hash = (SELECT phone_hash FROM me)) THEN 'identity_used'
        WHEN EXISTS (SELECT 1 FROM holders h
                       JOIN public.anti_cheat_device_sightings d ON d.user_id = h.user_id
                      WHERE h.user_id <> p_user_id AND lower(d.device_id) IN (SELECT device_id FROM my_devices)) THEN 'identity_used'
        ELSE 'ok'
    END
$function$;

-- New: one transaction-scoped lock per phone, so two accounts on one phone
-- cannot both pass the check before either grant is written.
CREATE FUNCTION public.trivia_free_entry_identity_lock_v1(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trivia-free-entry:' || COALESCE(
        (SELECT v.phone_hash FROM public.ca_signup_promo_verified_phones v WHERE v.user_id = p_user_id),
        p_user_id::text), 0));
END
$function$;

DO $mig$
DECLARE d text; n text;
BEGIN
    -- The account-level rule stays as the base; eligibility adds the identity rule.
    d := pg_get_functiondef('public.trivia_pvp_first_match_free_eligible_v1(uuid, uuid)'::regprocedure);
    EXECUTE replace(d, 'FUNCTION public.trivia_pvp_first_match_free_eligible_v1(', 'FUNCTION public.trivia_pvp_first_match_free_base_v1(');
    n := replace(d, E'    SELECT p_user_id IS NOT NULL\n',
        E'    SELECT p_user_id IS NOT NULL\n       -- One free match per verified phone and device (2026-12-17).\n       AND public.trivia_free_entry_identity_v1(p_user_id, ''pvp'') = ''ok''\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: pvp eligibility'; END IF;
    EXECUTE n;

    d := pg_get_functiondef('public.trivia_nightly_first_entry_free_eligible_v1(uuid)'::regprocedure);
    n := replace(d, E'    SELECT p_user_id IS NOT NULL\n',
        E'    SELECT p_user_id IS NOT NULL\n       -- One free entry per verified phone and device (2026-12-17).\n       AND public.trivia_free_entry_identity_v1(p_user_id, ''nightly'') = ''ok''\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: nightly eligibility'; END IF;
    EXECUTE n;

    d := pg_get_functiondef('public.trivia_ledger_first_pvp_free_entry(text, uuid, uuid, integer)'::regprocedure);
    n := replace(d, E'    IF NOT public.trivia_pvp_first_match_free_eligible_v1(p_beneficiary_id, p_match_id) THEN',
        E'    PERFORM public.trivia_free_entry_identity_lock_v1(p_beneficiary_id);\n    IF NOT public.trivia_pvp_first_match_free_eligible_v1(p_beneficiary_id, p_match_id) THEN');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: pvp ledger'; END IF;
    EXECUTE n;

    d := pg_get_functiondef('public.trivia_ledger_first_nightly_free_entry(text, uuid, uuid, integer)'::regprocedure);
    n := replace(d, E'    IF NOT public.trivia_nightly_first_entry_free_eligible_v1(p_beneficiary_id) THEN',
        E'    PERFORM public.trivia_free_entry_identity_lock_v1(p_beneficiary_id);\n    IF NOT public.trivia_nightly_first_entry_free_eligible_v1(p_beneficiary_id) THEN');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: nightly ledger'; END IF;
    EXECUTE n;
END
$mig$;

-- New: why the free match is not offered, for the screen. Only says
-- "phone_required" to an account that would otherwise qualify.
CREATE FUNCTION public.trivia_pvp_first_match_free_reason_v1(p_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT CASE
        WHEN public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL) THEN 'eligible'
        WHEN public.trivia_free_entry_identity_v1(p_user_id, 'pvp') = 'phone_required'
             AND public.trivia_pvp_first_match_free_base_v1(p_user_id, NULL) THEN 'phone_required'
        ELSE NULL
    END
$function$;

DO $mig$
DECLARE d text; n text;
BEGIN
    d := pg_get_functiondef('public.trivia_pvp_quote_v3(uuid)'::regprocedure);
    n := replace(d, E'''eligible'', public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL),',
        E'''eligible'', public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL),\n            ''reason'', public.trivia_pvp_first_match_free_reason_v1(p_user_id),');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: quote'; END IF;
    EXECUTE n;
END
$mig$;

REVOKE ALL ON FUNCTION public.trivia_free_entry_identity_v1(uuid, text), public.trivia_free_entry_identity_lock_v1(uuid),
    public.trivia_pvp_first_match_free_base_v1(uuid, uuid), public.trivia_pvp_first_match_free_reason_v1(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_free_entry_identity_v1(uuid, text), public.trivia_pvp_first_match_free_base_v1(uuid, uuid),
    public.trivia_pvp_first_match_free_reason_v1(uuid) TO service_role;

DO $post$
DECLARE v record;
BEGIN
    FOR v IN SELECT * FROM (VALUES
        ('public.trivia_free_entry_identity_v1(uuid, text)', '2216d8f404194e5f04ad11579067aed9'),
        ('public.trivia_free_entry_identity_lock_v1(uuid)', '0a6d2a7e03e36ac723b337424bc1b415'),
        ('public.trivia_pvp_first_match_free_base_v1(uuid, uuid)', '15ebfa32b431f024f24e747c77482c11'),
        ('public.trivia_pvp_first_match_free_reason_v1(uuid)', '5a6f3d0a3570f9e730533e304007839b'),
        ('public.trivia_pvp_first_match_free_eligible_v1(uuid, uuid)', '3884800616ca2e7ee9c8730e17733d6f'),
        ('public.trivia_nightly_first_entry_free_eligible_v1(uuid)', 'd0edcbc81a8c326b523b3c0349367249'),
        ('public.trivia_ledger_first_pvp_free_entry(text, uuid, uuid, integer)', '99c845aee767f5535c2bf220694d2d13'),
        ('public.trivia_ledger_first_nightly_free_entry(text, uuid, uuid, integer)', 'aec6db03502f718d47e0541e6052c0d5'),
        ('public.trivia_pvp_quote_v3(uuid)', '5f56687b1358172a879dee74c1591ceb')) AS x(sig, want)
    LOOP
        IF md5(pg_get_functiondef(v.sig::regprocedure)) IS DISTINCT FROM v.want THEN
            RAISE EXCEPTION 'post-check failed: % differs from the rehearsed definition', v.sig;
        END IF;
        IF has_function_privilege('anon', v.sig, 'EXECUTE') OR has_function_privilege('authenticated', v.sig, 'EXECUTE') THEN
            RAISE EXCEPTION 'post-check failed: a browser role can call %', v.sig;
        END IF;
    END LOOP;
END
$post$;
