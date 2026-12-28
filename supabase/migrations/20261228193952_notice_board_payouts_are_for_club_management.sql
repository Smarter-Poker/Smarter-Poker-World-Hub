-- 20261228193952_notice_board_payouts_are_for_club_management.sql
-- TIER: 2   AFFECTS: Notice Board reads, its row policies, the payout card
-- IRREVERSIBLE: no (no row is changed)
--
-- WHY (Dan, 2026-12-28): every agent and super agent is a member of the club
-- Notice Board, and "A REGULAR MEMBER SHOULD NEVER BE ABLE TO SEE THIS" about
-- its payouts. Players were already shut out (fn_club_notice_role is NULL for
-- them). Agents were not: every payout notice, its replies and its manager
-- notes reached all of them through the board, search, unread counts, realtime
-- and reply notifications. And fn_cashout_request_card answered any signed in
-- account that held a request id: its access check (20261023173104) was lost
-- when 20261117203000 replaced the function.
--
-- HOW: one rule, fn_notice_is_payout, read everywhere. A payout notice exists
-- only for the owner, co-owners and admins; to an agent it is "Entry Not
-- Found". Enrolment is unchanged. An agent still handles a request of the
-- agent's own players on the request itself.
--
-- ALSO: editing, pinning, marking paid and deleting a notice, and payout notes,
-- failed for everyone on a column that does not exist (step 12). Payouts cannot
-- be kept from anyone if a notice cannot be changed or removed.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $pin$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.fn_club_notice_board(uuid,uuid,text,jsonb)', '3c36140a30e0c379abfba8ab4d384f7b'),
  ('public.fn_notice_entry(uuid,uuid)', '7ad918636865e0509dca33364e493d00'),
  ('public.fn_club_notice_unread_counts(uuid,uuid[])', '93f8328e1fddeb86d0c410cd3ac91402'),
  ('public.fn_cashout_request_card(uuid)', 'ad70def9acdde7cf5ed569d8fd73b540')) v(signature, body)
 LOOP
  IF md5(pg_get_functiondef(to_regprocedure(r.signature))) IS DISTINCT FROM r.body THEN
   RAISE EXCEPTION '% changed since it was read. Review before replacing.', r.signature;
  END IF;
 END LOOP;
 IF to_regprocedure('public.fn_notice_is_payout(uuid,text)') IS NOT NULL
  OR to_regprocedure('public.fn_notice_visible_to(uuid,uuid,uuid,text)') IS NOT NULL
  OR to_regprocedure('public.fn_notice_is_readable(uuid)') IS NOT NULL THEN
  RAISE EXCEPTION 'The payout visibility functions already exist';
 END IF;
END $pin$;

-- The one definition of a payout notice. A decided request keeps its cashout_id.
CREATE FUNCTION public.fn_notice_is_payout(p_cashout uuid, p_status text)
 RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $function$ SELECT p_cashout IS NOT NULL OR COALESCE(p_status IN ('pending_payout', 'paid'), false) $function$;

CREATE FUNCTION public.fn_notice_visible_to(p_club uuid, p_user uuid, p_cashout uuid, p_status text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
 SELECT COALESCE(CASE WHEN public.fn_notice_is_payout(p_cashout, p_status)
   THEN r.role IN ('owner', 'co_owner', 'admin') ELSE r.role IS NOT NULL END, false)
 FROM (SELECT public.fn_club_notice_role(p_club, p_user) AS role) r
$function$;

-- For the policies of the rows that hang off a notice.
CREATE FUNCTION public.fn_notice_is_readable(p_notice uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.club_notice_board n
  WHERE n.id = p_notice AND public.fn_notice_visible_to(n.club_id, auth.uid(), n.cashout_id, n.status))
$function$;

REVOKE ALL ON FUNCTION public.fn_notice_is_payout(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_notice_visible_to(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_notice_is_readable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_notice_is_payout(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_notice_visible_to(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_notice_is_readable(uuid) TO authenticated, service_role;

-- Two long functions change only at the places named here. Each old text must
-- appear exactly the stated number of times, or nothing is installed.
DO $patch$
DECLARE
 v_def text; e record; v_seen integer;
 k_mine CONSTANT text := '(v_manages OR NOT public.fn_notice_is_payout(cashout_id, status))';
BEGIN
 v_def := pg_get_functiondef('public.fn_club_notice_board(uuid,uuid,text,jsonb)'::regprocedure);
 FOR e IN SELECT * FROM (VALUES
  (1, 1, $o$  v_role text; v_id uuid;$o$, $n$  v_role text; v_manages boolean := false; v_id uuid;$n$),
  (2, 1, $o$'Active Club Membership Required' USING ERRCODE='42501'; END IF;
$o$, $n$'Active Club Membership Required' USING ERRCODE='42501'; END IF;
  v_manages := v_role IN ('owner', 'co_owner', 'admin');

  -- Payouts are for club management. To an agent a payout notice does not exist.
  IF NOT v_manages AND p_action IN ('entry', 'list_replies', 'create_reply', 'delete_reply', 'vote_poll', 'toggle_reaction')
    AND EXISTS (SELECT 1 FROM public.club_notice_board n
      WHERE n.club_id = p_club AND public.fn_notice_is_payout(n.cashout_id, n.status)
        AND n.id = CASE WHEN p_action = 'delete_reply'
          THEN (SELECT rp.notice_id FROM public.club_notice_board_replies rp WHERE rp.id = (p_payload->>'reply_id')::uuid)
          ELSE (p_payload->>'id')::uuid END) THEN
    RAISE EXCEPTION 'Entry Not Found' USING ERRCODE='P0002';
  END IF;
$n$),
  -- Search
  (3, 1, $o$      WHERE n.club_id = p_club
        AND NOT n.is_deleted
$o$, $n$      WHERE n.club_id = p_club
        AND NOT n.is_deleted
        AND (v_manages OR NOT public.fn_notice_is_payout(n.cashout_id, n.status))
$n$),
  -- Older pages, the newest page and the pinned list
  (4, 3, $o$        WHERE club_id = p_club AND NOT is_deleted
          AND (scheduled_for IS NULL OR scheduled_for <= v_now)
$o$, $n$        WHERE club_id = p_club AND NOT is_deleted
          AND {mine}
          AND (scheduled_for IS NULL OR scheduled_for <= v_now)
$n$),
  -- The unread line
  (5, 1, $o$      WHERE n.club_id = p_club AND NOT n.is_deleted
$o$, $n$      WHERE n.club_id = p_club AND NOT n.is_deleted
        AND (v_manages OR NOT public.fn_notice_is_payout(n.cashout_id, n.status))
$n$),
  -- Who hears about a reply, a mention or a reminder
  (6, 1, $o$          AND public.fn_club_notice_role(p_club, uid) IS NOT NULL
$o$, $n$          AND public.fn_notice_visible_to(p_club, uid, v_old.cashout_id, v_old.status)
$n$),
  (7, 1, $o$           AND public.fn_club_notice_role(p_club, v_mention_uid) IS NOT NULL
$o$, $n$           AND public.fn_notice_visible_to(p_club, v_mention_uid, v_old.cashout_id, v_old.status)
$n$),
  (8, 1, $o$        AND public.fn_club_notice_role(p_club, m.user_id) IS NOT NULL
        AND NOT EXISTS ($o$, $n$        AND public.fn_notice_visible_to(p_club, m.user_id, v_old.cashout_id, v_old.status)
        AND NOT EXISTS ($n$),
  (9, 1, $o$          AND public.fn_club_notice_role(p_club, m.user_id) IS NOT NULL;
$o$, $n$          AND public.fn_notice_visible_to(p_club, m.user_id, NULL, v_status);
$n$),
  (10, 1, $o$          AND public.fn_club_notice_role(p_club, parsed.uid) IS NOT NULL;
$o$, $n$          AND public.fn_notice_visible_to(p_club, parsed.uid, NULL, v_status);
$n$),
  -- A held notice that becomes a payout keeps only the mentions that may read it
  (11, 1, $o$      SET content = v_content, status = v_status, is_pinned = v_pin, attachments = v_attachments,
$o$, $n$      SET content = v_content, status = v_status, is_pinned = v_pin, attachments = v_attachments,
          mentions = CASE WHEN public.fn_notice_is_payout(NULL, v_status)
            THEN ARRAY(SELECT u FROM unnest(mentions) u WHERE public.fn_notice_visible_to(p_club, u, NULL, v_status))
            ELSE mentions END,
$n$),
  -- club_notice_board never had this column, so since 20261125020000 every edit,
  -- pin, delete and payout note failed. club_notice_board_audit records who did it.
  (12, 4, $o$updated_by = p_actor, updated_at$o$, $n$updated_at$n$)) v(step, times, old_text, new_text) ORDER BY step
 LOOP
  v_seen := (length(v_def) - length(replace(v_def, e.old_text, ''))) / length(e.old_text);
  IF v_seen <> e.times THEN RAISE EXCEPTION 'Notice Board step % matched % times, expected %', e.step, v_seen, e.times; END IF;
  v_def := replace(v_def, e.old_text, replace(e.new_text, '{mine}', k_mine));
 END LOOP;
 EXECUTE v_def;

 -- One notice: the viewer, and everyone it counts or names, may read it. The
 -- rule is written in line because this runs once for every member of the club.
 v_def := pg_get_functiondef('public.fn_notice_entry(uuid,uuid)'::regprocedure);
 FOR e IN SELECT * FROM (VALUES (1, 'm.user_id', 3), (2, 'rx.user_id', 2), (3, 'pv.user_id', 1), (4, 'p_actor', 1)) v(step, who, times) ORDER BY step
 LOOP
  v_seen := (length(v_def) - length(replace(v_def, 'public.fn_club_notice_role(n.club_id, ' || e.who || ') IS NOT NULL', '')))
   / length('public.fn_club_notice_role(n.club_id, ' || e.who || ') IS NOT NULL');
  IF v_seen <> e.times THEN RAISE EXCEPTION 'Notice entry % matched % times, expected %', e.who, v_seen, e.times; END IF;
  v_def := replace(v_def, 'public.fn_club_notice_role(n.club_id, ' || e.who || ') IS NOT NULL',
   '(CASE WHEN public.fn_notice_is_payout(n.cashout_id, n.status) THEN public.fn_club_notice_role(n.club_id, ' || e.who
   || ') IN (''owner'', ''co_owner'', ''admin'') ELSE public.fn_club_notice_role(n.club_id, ' || e.who || ') IS NOT NULL END)');
 END LOOP;
 EXECUTE v_def;
END $patch$;

CREATE OR REPLACE FUNCTION public.fn_club_notice_unread_counts(p_user uuid, p_clubs uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  WITH requested AS (
    SELECT c.club_id, c.role
    FROM (
      SELECT DISTINCT cid AS club_id, public.fn_club_notice_role(cid, p_user) AS role
      FROM unnest(COALESCE(p_clubs, '{}'::uuid[])) AS cid
      WHERE cid IS NOT NULL AND p_user IS NOT NULL
    ) c
    WHERE c.role IS NOT NULL
  ),
  counts AS (
    SELECT
      req.club_id,
      (
        SELECT count(*)::integer
        FROM public.club_notice_board n
        LEFT JOIN public.club_notice_board_reads r
          ON r.club_id = req.club_id AND r.user_id = p_user
        WHERE n.club_id = req.club_id
          AND NOT n.is_deleted
          AND (req.role IN ('owner', 'co_owner', 'admin') OR NOT public.fn_notice_is_payout(n.cashout_id, n.status))
          AND (n.scheduled_for IS NULL OR n.scheduled_for <= transaction_timestamp())
          AND n.author_id IS DISTINCT FROM p_user
          AND (r.last_read_at IS NULL OR COALESCE(n.scheduled_for, n.created_at) > r.last_read_at)
      ) AS unread_count
    FROM requested req
  )
  SELECT COALESCE(jsonb_object_agg(club_id::text, unread_count), '{}'::jsonb)
  FROM counts;
$function$;

-- The check 20261023173104 made, restored: the player who asked, the agent it
-- is assigned to, club management, or an agent above that player.
CREATE OR REPLACE FUNCTION public.fn_cashout_request_card(p_cashout_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
 SELECT public.fn_notice_cashout_card(auth.uid(), r.id)
   FROM public.cashout_requests r
  WHERE r.id = p_cashout_id AND auth.uid() IS NOT NULL
    AND (r.player_id = auth.uid() OR r.agent_id = auth.uid()
      OR COALESCE(public.fn_club_bank_role(r.club_id, auth.uid()) IN ('owner', 'co_owner', 'admin'), false)
      OR COALESCE(public.fn_club_is_in_downline(r.club_id, auth.uid(), r.player_id), false))
$function$;

-- Direct reads and realtime follow the same rule.
ALTER POLICY club_notice_member_read ON public.club_notice_board USING (
 public.fn_club_notice_access(club_id)
 AND ((scheduled_for IS NULL AND NOT public.fn_notice_is_payout(cashout_id, status))
  OR (scheduled_for <= transaction_timestamp() AND NOT public.fn_notice_is_payout(cashout_id, status))
  OR public.fn_club_notice_is_manager(club_id)));
ALTER POLICY club_notice_replies_member_read ON public.club_notice_board_replies
 USING (public.fn_club_notice_access(club_id) AND public.fn_notice_is_readable(notice_id));
ALTER POLICY club_notice_reactions_member_read ON public.club_notice_board_reactions
 USING (public.fn_club_notice_access(club_id) AND public.fn_notice_is_readable(notice_id));
ALTER POLICY club_notice_poll_votes_member_read ON public.club_notice_board_poll_votes
 USING (public.fn_club_notice_access(club_id) AND public.fn_notice_is_readable(notice_id));

-- Who is on the boards right now: every active agent, and no player.
DO $verify$
DECLARE v_missing integer; v_players integer;
BEGIN
 SELECT count(*) INTO v_missing FROM public.club_members m JOIN public.agents a ON a.club_id = m.club_id AND a.user_id = m.user_id
  WHERE m.role IN ('super_agent', 'agent', 'sub_agent') AND public.fn_club_notice_role(m.club_id, m.user_id) IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.club_messenger_staff_notice_groups g
      JOIN public.social_conversation_participants p ON p.conversation_id = g.conversation_id
      WHERE g.club_id = m.club_id AND p.user_id = m.user_id);
 SELECT count(*) INTO v_players FROM public.club_messenger_staff_notice_groups g
  JOIN public.social_conversation_participants p ON p.conversation_id = g.conversation_id
  WHERE public.fn_club_notice_role(g.club_id, p.user_id) IS NULL;
 IF v_missing <> 0 OR v_players <> 0 THEN
  RAISE EXCEPTION 'Notice Board membership is wrong: % agents missing, % people without a role', v_missing, v_players;
 END IF;
 IF has_function_privilege('anon', 'public.fn_notice_is_readable(uuid)', 'EXECUTE')
  OR has_function_privilege('authenticated', 'public.fn_notice_visible_to(uuid,uuid,uuid,text)', 'EXECUTE')
  OR has_function_privilege('authenticated', 'public.fn_club_notice_board(uuid,uuid,text,jsonb)', 'EXECUTE') THEN
  RAISE EXCEPTION 'A Notice Board function is open to the wrong role';
 END IF;
END $verify$;
COMMIT;
