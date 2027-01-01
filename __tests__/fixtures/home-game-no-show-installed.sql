-- Production's own bodies, read 2026-12-30, after a stand-in for the staff check.
CREATE OR REPLACE FUNCTION smarter_private.hg_is_group_staff(p_group uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.commander_home_groups WHERE id = p_group AND owner_id = p_user) $$;
CREATE OR REPLACE FUNCTION public.complete_home_game(p_game_id uuid, p_caller_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_game    RECORD;
    v_group   RECORD;
    v_attended int;
BEGIN
    IF auth.uid() IS NULL OR (auth.uid() <> p_caller_user_id) THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    SELECT * INTO v_game FROM commander_home_games WHERE id = p_game_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'GAME_NOT_FOUND'; END IF;

    IF v_game.status = 'completed' THEN
        RAISE EXCEPTION 'ALREADY_COMPLETED';
    END IF;
    IF v_game.status = 'cancelled' THEN
        RAISE EXCEPTION 'CANNOT_COMPLETE_CANCELLED';
    END IF;

    SELECT * INTO v_group FROM commander_home_groups WHERE id = v_game.group_id;

    IF v_game.host_id <> p_caller_user_id 
       AND v_group.owner_id <> p_caller_user_id
       AND NOT EXISTS (
           SELECT 1 FROM commander_home_members 
            WHERE group_id = v_game.group_id 
              AND user_id = p_caller_user_id
              AND role = 'admin' AND status = 'approved')
    THEN
        RAISE EXCEPTION 'NOT_AUTHORIZED';
    END IF;

    -- Flip to completed
    UPDATE commander_home_games
       SET status = 'completed', updated_at = NOW()
     WHERE id = p_game_id;

    -- Bump group's games_hosted
    UPDATE commander_home_groups
       SET games_hosted = COALESCE(games_hosted, 0) + 1
     WHERE id = v_game.group_id;

    -- Mark flakes: yes RSVPs that weren't checked in
    UPDATE commander_home_rsvps
       SET flaked = true
     WHERE game_id = p_game_id 
       AND response = 'yes' 
       AND checked_in_at IS NULL;

    -- Increment games_attended for checked-in members
    UPDATE commander_home_members m
       SET games_attended = COALESCE(m.games_attended, 0) + 1,
           last_attended  = NOW()
      FROM commander_home_rsvps r
     WHERE r.game_id = p_game_id
       AND r.user_id = m.user_id
       AND m.group_id = v_game.group_id
       AND r.checked_in_at IS NOT NULL;

    SELECT COUNT(*) INTO v_attended FROM commander_home_rsvps
     WHERE game_id = p_game_id AND checked_in_at IS NOT NULL;

    -- Audit
    INSERT INTO commander_home_audit_log (group_id, actor_id, target_type, target_id, action, metadata)
    VALUES (v_game.group_id, p_caller_user_id, 'game', p_game_id, 'completed',
            jsonb_build_object('attended', v_attended));

    RETURN jsonb_build_object(
        'success', true,
        'game_id', p_game_id,
        'attended_count', v_attended,
        'flaked_count', (SELECT COUNT(*) FROM commander_home_rsvps 
                          WHERE game_id = p_game_id AND flaked = true)
    );
END;
$function$;
CREATE OR REPLACE FUNCTION public.hg_member_reliability(p_group uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF NOT smarter_private.hg_is_group_staff(p_group, v_uid) THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'user_id', s.user_id,
    'confirmed', s.confirmed_count,
    'attended', s.attended_count,
    'no_shows', s.no_show_count,
    'reliability_pct', CASE WHEN s.confirmed_count > 0 THEN round((s.attended_count::numeric / s.confirmed_count::numeric) * 100)::int ELSE NULL END
  )), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      r.user_id,
      count(*) FILTER (WHERE r.response = 'yes' AND coalesce(r.is_confirmed, true)) AS confirmed_count,
      count(*) FILTER (WHERE r.checked_in_at IS NOT NULL) AS attended_count,
      count(*) FILTER (WHERE r.response = 'yes' AND coalesce(r.is_confirmed, true) AND r.checked_in_at IS NULL AND g.status = 'completed') AS no_show_count
    FROM public.commander_home_rsvps r
    JOIN public.commander_home_games g ON g.id = r.game_id
    WHERE g.group_id = p_group
      AND g.status IN ('completed', 'in_progress')
    GROUP BY r.user_id
  ) s;

  RETURN jsonb_build_object('ok', true, 'members', v_rows);
END;
$function$;
CREATE OR REPLACE FUNCTION public.fn_track_flake_strike()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_game        RECORD;
    v_group       RECORD;
    v_strikes     int;
    v_threshold   int;
BEGIN
    -- Only fire on transitions TO flaked=true
    IF NOT (NEW.flaked = true AND (OLD.flaked IS DISTINCT FROM true)) THEN 
        RETURN NEW; 
    END IF;

    SELECT * INTO v_game FROM commander_home_games WHERE id = NEW.game_id;
    SELECT * INTO v_group FROM commander_home_groups WHERE id = v_game.group_id;

    -- Increment the member's strike count for this group
    UPDATE commander_home_members 
       SET flake_strikes = flake_strikes + 1
     WHERE group_id = v_game.group_id AND user_id = NEW.user_id
    RETURNING flake_strikes INTO v_strikes;

    v_threshold := v_group.auto_ban_after_flakes;
    IF v_threshold IS NOT NULL AND v_strikes IS NOT NULL AND v_strikes >= v_threshold THEN
        -- Auto-ban
        UPDATE commander_home_members
           SET status = 'banned'
         WHERE group_id = v_game.group_id AND user_id = NEW.user_id
           AND status <> 'banned';

        INSERT INTO commander_home_audit_log (group_id, actor_id, target_type, target_id, action, metadata)
        VALUES (v_game.group_id, NULL, 'member', NEW.user_id, 'auto_banned_flakes',
                jsonb_build_object('strikes', v_strikes, 'threshold', v_threshold, 
                                    'source_game_id', v_game.id));
    END IF;
    RETURN NEW;
END;
$function$;
CREATE TRIGGER trg_track_flake_strike AFTER UPDATE OF flaked ON public.commander_home_rsvps FOR EACH ROW EXECUTE FUNCTION public.fn_track_flake_strike();
