-- =======================================================================
-- offerwall_pays_a_transaction_once_and_its_ledger_is_server_only.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      promotions and micro tasks
-- AFFECTS:     public.fn_offerwall_settle, public.offerwall_ledger (read access)
-- IRREVERSIBLE: no
-- NEEDS:       20261225183831_offerwall_settle_holds_large_rewards
--
-- WHY:
--   1. The ledger is unique per transaction AND kind, and partners do not sign
--      the kind, so one paid task sent again as a screen-out was a second
--      payment. A credit whose reversal came first was paid as well, because
--      only a finished reversal was looked for. src/lib/offerwall/settle.mjs
--      refuses both, but it reads before it calls: two messages at the same
--      instant could both pass. The rule belongs under the player's lock.
--   2. A player could read their own ledger rows, and raw_payload is the
--      partner's message as it came. No page reads this table: every reader is
--      a server route.
--
-- HOW:
--   fn_offerwall_settle is rebuilt from the live body by exact replacements,
--   each found once, with the md5 checked before and after. MyLead can approve
--   a conversion after rejecting it, so a reversal with no credit does not
--   refuse a later MyLead credit. The code has the same exception.
--   No stored row and no balance changes.
--
-- ROLLBACK (a new migration): the settle body from 20261225183831, then
--   GRANT SELECT ON public.offerwall_ledger TO authenticated and the policy
--   offerwall_ledger_owner_read from 20261222180335.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $settle$
DECLARE
  signature constant text := 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)';
  body text;
  prior_acl aclitem[];
  prior_config text[];
  edit record;
BEGIN
  IF to_regprocedure(signature) IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle is missing';
  END IF;
  body := pg_get_functiondef(signature::regprocedure);
  SELECT p.proacl, p.proconfig INTO prior_acl, prior_config FROM pg_proc p WHERE p.oid = signature::regprocedure;
  -- The body 20261225183831 installs, read from production on 2026-12-26.
  IF md5(body) IS DISTINCT FROM '02e4afc1cc0e1a663ba9a24c3dd51688' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle changed since it was read (md5 %)', md5(body);
  END IF;

  FOR edit IN
    SELECT * FROM (VALUES
      (1,
$a$  IF v_kind = 'screenout' THEN
    v_day_start :=$a$,
$b$  -- ONE_TRANSACTION_PAYS_ONCE_20261226: partners do not sign the kind, so the
  -- same transaction under the other paying kind is the same payment.
  IF v_kind IN ('credit', 'screenout') AND EXISTS (
    SELECT 1 FROM public.offerwall_ledger
     WHERE provider = p_provider
       AND transaction_id = p_transaction_id
       AND kind = CASE v_kind WHEN 'credit' THEN 'screenout' ELSE 'credit' END
  ) THEN
    RETURN jsonb_build_object('ok', true, 'status', 'duplicate', 'diamonds', 0, 'duplicate', true);
  END IF;

  IF v_kind = 'screenout' THEN
    v_day_start :=$b$),
      (2,
$a$         AND status = 'reversed'
    ) THEN$a$,
$b$         AND (status = 'reversed'
              -- Its reversal came first. MyLead can approve after rejecting.
              OR (status = 'reversal_without_credit' AND p_provider <> 'mylead'))
    ) THEN$b$)
    ) AS e(n, old_text, new_text) ORDER BY n
  LOOP
    IF (length(body) - length(replace(body, edit.old_text, ''))) / length(edit.old_text) <> 1 THEN
      RAISE EXCEPTION 'pre-flight failed: edit % is not found exactly once', edit.n;
    END IF;
    body := replace(body, edit.old_text, edit.new_text);
  END LOOP;

  EXECUTE body;

  IF md5(pg_get_functiondef(signature::regprocedure)) IS DISTINCT FROM 'bad2242021d31a1e81ed428a3cff6a6b' THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle is not the reviewed body (md5 %)', md5(pg_get_functiondef(signature::regprocedure));
  END IF;
  IF (SELECT p.proacl IS DISTINCT FROM prior_acl OR p.proconfig IS DISTINCT FROM prior_config
        FROM pg_proc p WHERE p.oid = signature::regprocedure) THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle grants or settings changed';
  END IF;
END
$settle$;

DROP POLICY IF EXISTS offerwall_ledger_owner_read ON public.offerwall_ledger;
REVOKE ALL ON public.offerwall_ledger FROM PUBLIC, anon, authenticated;

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_ledger'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_ledger row level security is off';
  END IF;
  IF has_table_privilege('anon', 'public.offerwall_ledger', 'SELECT')
     OR has_table_privilege('authenticated', 'public.offerwall_ledger', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_ledger', 'SELECT')
     OR has_table_privilege('service_role', 'public.offerwall_ledger', 'INSERT') THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_ledger is not server-only';
  END IF;
END
$post$;

COMMIT;
