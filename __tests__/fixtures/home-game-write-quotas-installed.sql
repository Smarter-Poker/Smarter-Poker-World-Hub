-- public.fn_hg_enforce_quotas_on_write as production runs it (read 2026-12-31).
-- Pinned by md5 in home-game-listing-limits-postgres.test.mjs. Do not edit by hand.
CREATE OR REPLACE FUNCTION public.fn_hg_enforce_quotas_on_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid; v_count int;
BEGIN
  -- Bypass service_role / no-auth contexts
  v_uid := auth.uid();
  BEGIN
    IF v_uid IS NULL OR auth.role() = 'service_role' THEN RETURN NEW; END IF;
  EXCEPTION WHEN OTHERS THEN RETURN NEW;
  END;

  IF TG_TABLE_NAME = 'commander_home_groups' THEN
    -- Only enforce when caller is actually creating for themselves
    IF NEW.owner_id = v_uid THEN
      SELECT COUNT(*) INTO v_count FROM public.commander_home_groups
       WHERE owner_id = v_uid AND is_active = true;
      IF v_count >= 20 THEN
        RAISE EXCEPTION 'GROUP_QUOTA_EXCEEDED'
              USING HINT = 'max 20 active groups per user';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'commander_home_invite_tokens' THEN
    IF NEW.created_by = v_uid THEN
      SELECT COUNT(*) INTO v_count FROM public.commander_home_invite_tokens
       WHERE group_id = NEW.group_id
         AND is_active = true
         AND (expires_at IS NULL OR expires_at > NOW());
      IF v_count >= 50 THEN
        RAISE EXCEPTION 'TOKEN_QUOTA_EXCEEDED'
              USING HINT = 'max 50 active unexpired tokens per group';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'commander_home_games' THEN
    IF NEW.host_id = v_uid THEN
      SELECT COUNT(*) INTO v_count FROM public.commander_home_games
       WHERE group_id = NEW.group_id
         AND status = 'scheduled'
         AND scheduled_date >= CURRENT_DATE;
      IF v_count >= 100 THEN
        RAISE EXCEPTION 'SCHEDULED_GAMES_QUOTA_EXCEEDED'
              USING HINT = 'max 100 future-scheduled games per group';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
CREATE TRIGGER trg_hg_enforce_quotas BEFORE INSERT ON public.commander_home_groups FOR EACH ROW EXECUTE FUNCTION public.fn_hg_enforce_quotas_on_write();
CREATE TRIGGER trg_hg_enforce_quotas BEFORE INSERT ON public.commander_home_invite_tokens FOR EACH ROW EXECUTE FUNCTION public.fn_hg_enforce_quotas_on_write();
CREATE TRIGGER trg_hg_enforce_quotas BEFORE INSERT ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION public.fn_hg_enforce_quotas_on_write();
