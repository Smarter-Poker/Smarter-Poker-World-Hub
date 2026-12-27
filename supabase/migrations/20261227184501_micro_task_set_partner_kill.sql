-- =======================================================================
-- 20261227184501_micro_task_set_partner_kill.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Micro Tasks owner operations
-- AFFECTS:     public.fn_micro_task_set_partner_kill (new)
-- IRREVERSIBLE: no
--
-- WHY:
--   The kill switch must write current state and the audit row together.
--   The function is new. It ships after the relations exist.
--
-- HOW:
--   CREATE FUNCTION when the function is absent. If it is already present,
--   refuse unless md5(pg_get_functiondef(...)) matches the installed body.
--   Never CREATE OR REPLACE.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.micro_task_partner_kills') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.micro_task_partner_kills is missing';
  END IF;
  IF to_regprocedure('public.fn_micro_task_set_partner_kill(text,boolean,text,uuid)') IS NOT NULL
     AND md5(pg_get_functiondef('public.fn_micro_task_set_partner_kill(text,boolean,text,uuid)'::regprocedure))
         <> '88e1ad3442e4e35d7484f4a1b5e6f799' THEN
    RAISE EXCEPTION 'pre-flight failed: installed fn_micro_task_set_partner_kill body does not match';
  END IF;
END $$;

DO $install$
BEGIN
  IF to_regprocedure('public.fn_micro_task_set_partner_kill(text,boolean,text,uuid)') IS NULL THEN
    EXECUTE $create$
CREATE FUNCTION public.fn_micro_task_set_partner_kill(
  p_provider text,
  p_killed boolean,
  p_reason text,
  p_actor uuid
) RETURNS public.micro_task_partner_kills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_provider text := lower(btrim(COALESCE(p_provider, '')));
  v_row public.micro_task_partner_kills;
BEGIN
  IF v_provider = '' THEN
    RAISE EXCEPTION 'provider is required';
  END IF;
  IF v_provider IN ('smarterpoker', 'smarter') THEN
    RAISE EXCEPTION 'the Player Survey cannot be killed';
  END IF;
  IF p_killed IS TRUE AND btrim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'a kill needs a reason';
  END IF;

  INSERT INTO public.micro_task_partner_kills AS k (
    provider, killed, reason, killed_at, killed_by, restored_at, restored_by, updated_at
  ) VALUES (
    v_provider,
    COALESCE(p_killed, false),
    NULLIF(btrim(COALESCE(p_reason, '')), ''),
    CASE WHEN p_killed THEN now() ELSE NULL END,
    CASE WHEN p_killed THEN p_actor ELSE NULL END,
    CASE WHEN p_killed THEN NULL ELSE now() END,
    CASE WHEN p_killed THEN NULL ELSE p_actor END,
    now()
  )
  ON CONFLICT (provider) DO UPDATE SET
    killed = EXCLUDED.killed,
    reason = EXCLUDED.reason,
    killed_at = CASE WHEN EXCLUDED.killed THEN now() ELSE k.killed_at END,
    killed_by = CASE WHEN EXCLUDED.killed THEN p_actor ELSE k.killed_by END,
    restored_at = CASE WHEN EXCLUDED.killed THEN k.restored_at ELSE now() END,
    restored_by = CASE WHEN EXCLUDED.killed THEN k.restored_by ELSE p_actor END,
    updated_at = now()
  RETURNING * INTO v_row;

  INSERT INTO public.micro_task_partner_kill_audit (provider, action, reason, actor)
  VALUES (
    v_provider,
    CASE WHEN p_killed THEN 'kill' ELSE 'restore' END,
    NULLIF(btrim(COALESCE(p_reason, '')), ''),
    p_actor
  );

  RETURN v_row;
END;
$$;
$create$;
  END IF;
END
$install$;

REVOKE ALL ON FUNCTION public.fn_micro_task_set_partner_kill(text, boolean, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_micro_task_set_partner_kill(text, boolean, text, uuid) TO service_role;

DO $$
BEGIN
  IF to_regprocedure('public.fn_micro_task_set_partner_kill(text,boolean,text,uuid)') IS NULL THEN
    RAISE EXCEPTION 'post-apply failed: fn_micro_task_set_partner_kill is missing';
  END IF;
  IF md5(pg_get_functiondef('public.fn_micro_task_set_partner_kill(text,boolean,text,uuid)'::regprocedure))
       <> '88e1ad3442e4e35d7484f4a1b5e6f799' THEN
    RAISE EXCEPTION 'post-apply failed: fn_micro_task_set_partner_kill body does not match';
  END IF;
END $$;

COMMIT;
