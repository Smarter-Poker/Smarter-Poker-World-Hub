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

REVOKE ALL ON FUNCTION public.fn_micro_task_set_partner_kill(text, boolean, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_micro_task_set_partner_kill(text, boolean, text, uuid) TO service_role;

REVOKE ALL ON public.micro_task_partner_kills FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.micro_task_partner_kill_audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.offerwall_partner_weekly_reports FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.offerwall_weekly_payout_matches FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.offerwall_weekly_owner_summaries FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON public.micro_task_partner_kills TO service_role;
GRANT SELECT, INSERT ON public.micro_task_partner_kill_audit TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_partner_weekly_reports TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_weekly_payout_matches TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_weekly_owner_summaries TO service_role;