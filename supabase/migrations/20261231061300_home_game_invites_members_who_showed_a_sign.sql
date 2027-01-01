-- TIER: 2
-- AFFECTS: hg_send_host_invites; new smarter_private.hg_closed_by_owner_at(uuid) and
--   smarter_private.hg_may_be_invited_to_host(uuid).
-- IRREVERSIBLE: no. No table, row or grant changes. An invitation already sent stays sent.
-- periodic-work: none added. The hourly step of the push dispatcher that calls
--   hg_send_host_invites keeps its schedule.
-- @live-proof: md5(pg_get_functiondef('public.hg_send_host_invites()'::regprocedure)) = 'ce94f00104f11bbf3abcaf7ca05a2509'
-- @live-proof: to_regprocedure('smarter_private.hg_closed_by_owner_at(uuid)') IS NOT NULL
-- @live-proof: to_regprocedure('smarter_private.hg_may_be_invited_to_host(uuid)') IS NOT NULL
--
-- WHY: only a player checked in to three finished games was ever invited to
-- host. Two stronger signs were ignored: a setup started and left for three
-- days, and a group its own host closed at least thirty days ago. The strongest
-- sign is used, and hg_host_notices still allows one invitation per member, ever.
--   Not invited: a member with an active group; a banned, deleted or underage
-- account; the author of content a moderator banned; and a host with any closed
-- group that the host is not recorded as closing. Staff, a merge and a
-- moderator close groups too, so a closing nobody recorded is not a yes.
--   The run used to take the first two hundred members by id and only then ask
-- the hour and the switch, so two hundred members who could not be told held up
-- everybody after them. Now both are asked first, the strongest and oldest sign
-- goes first, and the limit counts invitations sent.
--   The release check's accounts and games are left out. hg_host_loop_canary
-- lifts its own group's mark inside the work it undoes, so it still sees one.
--
-- ROLLBACK: restore hg_send_host_invites from 20261231010000_home_game_host_loop,
-- then DROP FUNCTION smarter_private.hg_may_be_invited_to_host(uuid),
-- smarter_private.hg_closed_by_owner_at(uuid).
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_send_host_invites()'::regprocedure)) IS DISTINCT FROM '7b73357f238dc6312913733d7f382698' THEN
  RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: hg_send_host_invites' USING ERRCODE='55000'; END IF;
END $pre$;

-- When the owner closed the group, or NULL when it is open or the last to close
-- it was not its owner, or a moderator or a merge took it down.
CREATE FUNCTION smarter_private.hg_closed_by_owner_at(p_group uuid)
 RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT last_.created_at FROM public.commander_home_groups h
  CROSS JOIN LATERAL (SELECT l.action, l.actor_id, l.created_at FROM public.commander_home_audit_log l
    WHERE l.group_id = h.id AND l.action IN ('group.archived','group.reactivated') ORDER BY l.created_at DESC LIMIT 1) last_
  WHERE h.id = p_group AND h.is_active IS FALSE AND last_.action = 'group.archived' AND last_.actor_id = h.owner_id
    AND NOT EXISTS (SELECT 1 FROM public.commander_home_audit_log l WHERE l.group_id = h.id AND l.target_type = 'group'
      AND l.action IN ('moderation.hide_content','moderation.delete_content','moderation.strike_author','moderation.ban_author'))
    AND NOT EXISTS (SELECT 1 FROM public.commander_home_audit_log l WHERE l.target_id = h.id AND l.action = 'group.duplicate_merged')
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_closed_by_owner_at(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION smarter_private.hg_may_be_invited_to_host(p_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user AND u.deleted_at IS NULL
     AND (u.banned_until IS NULL OR u.banned_until <= now())
     AND NOT EXISTS (SELECT 1 FROM public.banned_signup_emails b WHERE b.banned_profile_id = u.id OR b.email_key = public.fn_signup_email_key(u.email)))
  AND NOT EXISTS (SELECT 1 FROM public.profiles f WHERE f.id = p_user AND f.status = 'deleted')
  AND NOT public.fn_ca_is_fixture_account(p_user)
  -- Held or confirmed as underage.
  AND NOT EXISTS (SELECT 1 FROM public.hg_age_flags a WHERE a.user_id = p_user AND a.outcome IS DISTINCT FROM 'cleared')
  AND NOT EXISTS (SELECT 1 FROM public.commander_home_content_reports c WHERE c.content_author_id = p_user AND c.action_taken = 'ban_author')
  AND NOT EXISTS (SELECT 1 FROM public.commander_home_groups h WHERE h.owner_id = p_user
    AND (h.is_active IS NOT FALSE OR smarter_private.hg_closed_by_owner_at(h.id) IS NULL))
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_may_be_invited_to_host(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.hg_send_host_invites()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p record; sent_ int := 0; zones text[];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('public.hg_send_host_invites', 0));
 SELECT array_agg(name) INTO zones FROM pg_catalog.pg_timezone_names;
 FOR p IN
   SELECT best.* FROM (
     SELECT DISTINCT ON (s.user_id) s.* FROM (
       -- A setup with a name or past its first step; opening the page is not a sign.
       SELECT 1 AS rank, d.owner AS user_id, d.updated_at AS since, d.draft #>> '{fields,timezone}' AS zone,
         'Finish Setting Up Your Game' AS title,
         'Your Setup Is Saved Where You Left Off. Finish It And Players Can Find Your Game.' AS message,
         '/hub/my-poker-nights#host-your-own' AS link
        FROM public.hg_setup_drafts d
        WHERE d.updated_at BETWEEN now() - interval '60 days' AND now() - interval '3 days'
          AND (btrim(coalesce(d.draft #>> '{fields,name}', '')) <> '' OR coalesce(d.draft ->> 'step', '1') <> '1')
          AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = d.owner
            AND (u.raw_app_meta_data ->> 'home_games_qualification_fixture' = 'true' OR lower(u.email) LIKE '%@probe.smarter.poker'))
       UNION ALL
       SELECT 2, h.owner_id, c.at, h.timezone, 'Ready To Host Again?',
         'Your Group Is Still Here With Its Members And Settings. Reactivate It Whenever You Like.',
         '/hub/commander/home-games/' || h.id || '/manage'
        FROM public.commander_home_groups h CROSS JOIN LATERAL (SELECT smarter_private.hg_closed_by_owner_at(h.id) AS at) c
        WHERE h.is_active IS FALSE AND h.owner_id IS NOT NULL AND NOT smarter_private.hg_is_fixture_group(h.id)
          AND c.at BETWEEN now() - interval '365 days' AND now() - interval '30 days'
       UNION ALL
       SELECT 3, r.user_id, max(r.checked_in_at), (array_agg(coalesce(nullif(e.timezone,''), h.timezone) ORDER BY e.scheduled_date DESC))[1],
         'Ready To Host Your Own Game?',
         'You Have Played Enough Home Games To Know What Works. Start Yours With Your Usual Game Already Filled In.',
         '/hub/my-poker-nights#host-your-own'
        FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id = r.game_id
        JOIN public.commander_home_groups h ON h.id = e.group_id
        WHERE r.checked_in_at IS NOT NULL AND e.status = 'completed' AND NOT smarter_private.hg_is_fixture_group(h.id)
        GROUP BY r.user_id HAVING count(*) >= 3 AND smarter_private.hg_host_invite_facts(r.user_id) IS NOT NULL
     ) s ORDER BY s.user_id, s.rank, s.since DESC
   ) best
   WHERE NOT EXISTS (SELECT 1 FROM public.hg_host_notices k WHERE k.user_id = best.user_id AND k.kind = 'host_invite')
     AND NOT EXISTS (SELECT 1 FROM public.notification_preferences n
       WHERE n.user_id = best.user_id AND public.fn_notification_pref_off(n.push_type_prefs -> 'home_host_tips'))
     -- A browser wrote the draft's zone, so an unknown one falls back instead of stopping the run.
     AND smarter_private.hg_daytime(CASE WHEN best.zone = ANY(zones) THEN best.zone END)
     AND smarter_private.hg_may_be_invited_to_host(best.user_id)
   ORDER BY best.rank, best.since, best.user_id
 LOOP
   EXIT WHEN sent_ >= 200;
   IF smarter_private.hg_notice(p.user_id, 'home_host_invite', 'home_host_tips', p.title, p.message, p.link, '{}'::jsonb) THEN
     INSERT INTO public.hg_host_notices(user_id, kind, sent_at) VALUES (p.user_id, 'host_invite', now());
     sent_ := sent_ + 1;
   END IF;
 END LOOP;
 RETURN sent_;
END $$;
REVOKE ALL ON FUNCTION public.hg_send_host_invites() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hg_send_host_invites() TO service_role;

DO $check$
BEGIN
 IF md5(pg_get_functiondef('public.hg_send_host_invites()'::regprocedure)) IS DISTINCT FROM 'ce94f00104f11bbf3abcaf7ca05a2509' THEN
  RAISE EXCEPTION 'Post-image differs for hg_send_host_invites (%)', md5(pg_get_functiondef('public.hg_send_host_invites()'::regprocedure)); END IF;
 IF has_function_privilege('authenticated', 'public.hg_send_host_invites()', 'EXECUTE') OR has_function_privilege('anon', 'public.hg_send_host_invites()', 'EXECUTE')
  OR NOT has_function_privilege('service_role', 'public.hg_send_host_invites()', 'EXECUTE') THEN
  RAISE EXCEPTION 'post-apply assertion failed: grants'; END IF;
END $check$;

-- Runs once and undoes itself, so installing invites nobody.
-- @probe-for: public.hg_send_host_invites
DO $probe$
BEGIN
 IF smarter_private.hg_may_be_invited_to_host(gen_random_uuid()) THEN RAISE EXCEPTION 'an unknown account may not be invited'; END IF;
 PERFORM public.hg_send_host_invites();
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
