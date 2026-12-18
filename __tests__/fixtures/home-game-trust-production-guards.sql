-- Production definitions read from PokerIQ-Production with pg_get_functiondef on 2026-12-17.
-- The trust PostgreSQL test installs them so account deletion and group closing
-- are proved against the same guards that run in production.
CREATE OR REPLACE FUNCTION public.protect_home_group_owner_id()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_role text := current_user;
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF v_role IN ('postgres', 'supabase_admin', 'service_role',
                  'supabase_auth_admin', 'supabase_storage_admin') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'DIRECT_OWNER_TRANSFER_FORBIDDEN'
      USING ERRCODE = '42501',
            HINT = 'use the transfer_home_group_ownership RPC; direct UPDATE of '
                || 'owner_id bypasses member-role promotion/demotion and audit logging';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.protect_home_group_owner_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_owner_id uuid;
  v_row      commander_home_members%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_row := OLD;
  ELSE
    v_row := NEW;
  END IF;

  SELECT owner_id INTO v_owner_id
  FROM commander_home_groups WHERE id = v_row.group_id;

  IF v_owner_id IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF v_row.user_id IS DISTINCT FROM v_owner_id THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Cannot remove the current owner from their home group. '
      'Transfer ownership first (transfer_home_group_ownership RPC).'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF NEW.role <> 'owner' THEN
      RAISE EXCEPTION 'Cannot change role of the current group owner. '
        'Transfer ownership first (transfer_home_group_ownership RPC).'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status <> 'approved' THEN
      RAISE EXCEPTION 'Cannot change status of the current group owner to %. '
        'The owner is always an approved member.', NEW.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.verify_home_group_owner_consistency()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_owner_id uuid;
  v_owner_member_user_id uuid;
BEGIN
  SELECT owner_id INTO v_owner_id
  FROM public.commander_home_groups
  WHERE id = COALESCE(NEW.group_id, OLD.group_id);

  IF v_owner_id IS NULL THEN RETURN NULL; END IF;

  SELECT user_id INTO v_owner_member_user_id
  FROM public.commander_home_members
  WHERE group_id = COALESCE(NEW.group_id, OLD.group_id)
    AND role = 'owner';

  IF v_owner_member_user_id IS NULL THEN
    RAISE EXCEPTION 'Home group % has no owner-member row. The creator '
      'must always be seated as role=owner.',
      COALESCE(NEW.group_id, OLD.group_id)
      USING ERRCODE = '23514';
  END IF;

  IF v_owner_member_user_id <> v_owner_id THEN
    RAISE EXCEPTION 'Home group % has mismatched ownership: owner_id=% but '
      'the role=owner member row belongs to user %.',
      COALESCE(NEW.group_id, OLD.group_id), v_owner_id, v_owner_member_user_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_members_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_role text := current_user;
  v_active_games int;
BEGIN
  -- Active-host guard fires for EVERYONE unless explicitly skipped
  IF COALESCE(current_setting('app.hg_skip_active_host_check', true), '') <> '1' THEN
    SELECT COUNT(*) INTO v_active_games
      FROM commander_home_games
     WHERE group_id = OLD.group_id
       AND host_id  = OLD.user_id
       AND status IN ('scheduled','confirmed','in_progress');
    IF v_active_games > 0 THEN
      RAISE EXCEPTION 'MEMBER_IS_ACTIVE_GAME_HOST'
            USING HINT = 'member hosts ' || v_active_games
                      || ' active game(s) in this group; cancel or reassign them first';
    END IF;
  END IF;

  -- Service-role / postgres / RPC bypass
  IF v_role IN ('postgres', 'supabase_admin', 'service_role',
                'supabase_auth_admin', 'supabase_storage_admin') THEN
    RETURN OLD;
  END IF;

  -- Self-delete: allowed UNLESS status='banned' (ban-evasion prevention)
  IF OLD.user_id = v_caller THEN
    IF OLD.status = 'banned' THEN
      RAISE EXCEPTION 'BANNED_CANNOT_LEAVE'
            USING HINT = 'banned members cannot leave the group to erase the ban record; '
                      || 'contact a group admin if you believe the ban is a mistake';
    END IF;
    RETURN OLD;
  END IF;

  -- Staff kick via RPC (manage_home_group_member sets this GUC)
  IF COALESCE(current_setting('app.hg_member_remove_allowed', true), '') = '1' THEN
    RETURN OLD;
  END IF;

  -- Otherwise: block. Staff must use manage_home_group_member RPC.
  RAISE EXCEPTION 'DIRECT_MEMBER_DELETE_FORBIDDEN'
        USING HINT = 'use manage_home_group_member RPC with action=remove '
                  || 'so the kick is audit-logged and notifications are sent';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_block_home_member_ban_evasion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_is_staff boolean;
BEGIN
  -- Internal / cron / trigger-chain contexts have no JWT. Allow.
  IF v_caller IS NULL THEN
    RETURN OLD;
  END IF;

  -- service_role (server-side admin code) bypass
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN OLD;
  END IF;

  -- If the row being deleted isn't banned, nothing special to check here
  IF OLD.status <> 'banned' THEN
    RETURN OLD;
  END IF;

  -- Banned row being deleted. Only staff of this group may do so (to
  -- permanently remove the person from the group, e.g. after an appeal).
  v_is_staff := fn_home_is_group_staff(v_caller, OLD.group_id);

  IF NOT v_is_staff THEN
    RAISE EXCEPTION
      'Cannot delete your own banned member row. Banned members cannot leave a group to evade their ban.'
      USING ERRCODE = '42501',
            HINT = 'Contact a group admin if you believe this ban is in error.';
  END IF;

  RETURN OLD;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_seat_reservation_immutability()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role text := current_user;
  v_is_service boolean;
BEGIN
  v_is_service := v_role IN ('postgres', 'supabase_admin', 'service_role',
                             'supabase_auth_admin', 'supabase_storage_admin');

  IF v_is_service THEN
    RETURN NEW;
  END IF;

  -- Pure identity columns: immutable (unchanged from prior pass 7)
  IF NEW.table_id IS DISTINCT FROM OLD.table_id THEN
    RAISE EXCEPTION 'RESERVATION_IMMUTABLE'
          USING HINT = 'table_id cannot be changed on an existing reservation';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'RESERVATION_IMMUTABLE'
          USING HINT = 'user_id cannot be changed on an existing reservation';
  END IF;
  IF NEW.claimed_by_user_id IS DISTINCT FROM OLD.claimed_by_user_id THEN
    RAISE EXCEPTION 'RESERVATION_IMMUTABLE'
          USING HINT = 'claimed_by_user_id cannot be changed on an existing reservation';
  END IF;
  IF NEW.is_guest IS DISTINCT FROM OLD.is_guest THEN
    RAISE EXCEPTION 'RESERVATION_IMMUTABLE'
          USING HINT = 'is_guest cannot be flipped on an existing reservation';
  END IF;
  IF NEW.member_id IS DISTINCT FROM OLD.member_id THEN
    RAISE EXCEPTION 'RESERVATION_IMMUTABLE'
          USING HINT = 'member_id cannot be changed on an existing reservation';
  END IF;

  -- NEW in pass 33: seat_number cannot be changed via direct UPDATE.
  -- Must go through rpc_hg_change_seat (SECURITY DEFINER → bypass above).
  IF NEW.seat_number IS DISTINCT FROM OLD.seat_number THEN
    RAISE EXCEPTION 'SEAT_CHANGE_REQUIRES_RPC'
          USING HINT = 'seat_number changes must go through rpc_hg_change_seat '
                    || 'to maintain atomicity and shadow-rsvp sync';
  END IF;

  -- Status transitions (layered rule)
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'released' THEN
      RAISE EXCEPTION 'RESERVATION_STATUS_TERMINAL'
            USING HINT = 'released reservations cannot be resurrected';
    END IF;
    -- NEW in pass 33: users cannot self-promote reserved → seated.
    -- That transition is ONLY legitimate via rpc_hg_start_table
    -- (SECURITY DEFINER → bypass above).
    IF OLD.status = 'reserved' AND NEW.status = 'seated' THEN
      RAISE EXCEPTION 'SEAT_MATERIALIZATION_REQUIRES_RPC'
            USING HINT = 'reserved → seated transition is owned by '
                      || 'rpc_hg_start_table (host materialization). '
                      || 'Users can release a reservation but not seat '
                      || 'themselves directly.';
    END IF;
    IF OLD.status = 'reserved' AND NEW.status NOT IN ('seated','released') THEN
      RAISE EXCEPTION 'INVALID_RESERVATION_TRANSITION'
            USING HINT = 'from reserved, only seated or released are allowed (got '||NEW.status||')';
    END IF;
    IF OLD.status = 'seated' AND NEW.status <> 'released' THEN
      RAISE EXCEPTION 'INVALID_RESERVATION_TRANSITION'
            USING HINT = 'from seated, only released is allowed (got '||NEW.status||')';
    END IF;
  END IF;

  IF NEW.guest_name IS DISTINCT FROM OLD.guest_name THEN
    IF OLD.is_guest = false OR OLD.status <> 'reserved' THEN
      RAISE EXCEPTION 'GUEST_NAME_LOCKED'
            USING HINT = 'guest_name is only editable on reserved guest seats';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_member_field_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_is_staff boolean;
  v_is_self  boolean;
BEGIN
  IF v_caller IS NULL THEN
    RETURN NEW;
  END IF;

  v_is_staff := fn_home_is_group_staff(v_caller, NEW.group_id);
  v_is_self  := (v_caller = NEW.user_id);

  IF v_is_staff THEN
    RETURN NEW;
  END IF;

  IF NOT v_is_self THEN
    RAISE EXCEPTION 'Cannot modify another member''s row'
      USING ERRCODE = '42501';
  END IF;

  -- ─────────────────── privileged field guards ───────────────────
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Cannot change your own role. Only group staff can change member roles.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Cannot change your own status. Only group staff can approve/ban members.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.can_host IS DISTINCT FROM OLD.can_host THEN
    RAISE EXCEPTION 'Cannot change your own can_host flag. Only group staff can grant hosting.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.is_regular IS DISTINCT FROM OLD.is_regular THEN
    RAISE EXCEPTION 'Cannot change your own is_regular flag. Only group staff can mark regulars.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.flake_strikes IS DISTINCT FROM OLD.flake_strikes THEN
    RAISE EXCEPTION 'Cannot change your own flake_strikes. Only group staff can adjust strikes.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.host_private_note IS DISTINCT FROM OLD.host_private_note THEN
    RAISE EXCEPTION 'Cannot edit host_private_note. This is a staff-only field.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.probation_until IS DISTINCT FROM OLD.probation_until THEN
    RAISE EXCEPTION 'Cannot change your own probation_until. Only group staff can set probation.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.invited_by IS DISTINCT FROM OLD.invited_by THEN
    RAISE EXCEPTION 'Cannot change invited_by. This reflects historical join path.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.group_id IS DISTINCT FROM OLD.group_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Cannot reassign group_id or user_id on a member row.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
    RAISE EXCEPTION 'Cannot change your own joined_at. This reflects historical join date.'
      USING ERRCODE = '42501';
  END IF;

  -- ─────── Pass 37: stat + identity-type fields (5 new blocks) ───────
  IF NEW.games_attended IS DISTINCT FROM OLD.games_attended THEN
    RAISE EXCEPTION 'Cannot change your own games_attended. Stat is server-maintained via check-in flow.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.games_hosted IS DISTINCT FROM OLD.games_hosted THEN
    RAISE EXCEPTION 'Cannot change your own games_hosted. Stat is server-maintained via game-creation flow.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.last_attended IS DISTINCT FROM OLD.last_attended THEN
    RAISE EXCEPTION 'Cannot change your own last_attended. Stat is server-maintained via check-in flow.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.is_roster_only IS DISTINCT FROM OLD.is_roster_only THEN
    RAISE EXCEPTION 'Cannot change your own is_roster_only. Identity type is set by staff at add-to-roster time.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.added_by_user_id IS DISTINCT FROM OLD.added_by_user_id THEN
    RAISE EXCEPTION 'Cannot change your own added_by_user_id. Historical provenance is immutable.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.pending_nudge_sent_at IS DISTINCT FROM OLD.pending_nudge_sent_at THEN
    RAISE EXCEPTION 'Cannot change your own pending_nudge_sent_at. This is set by server nudge jobs.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_game_insert_and_cancel_meta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role text := current_user;
  v_caller uuid := auth.uid();
BEGIN
  -- Service-role / postgres bypass (cancel_home_game, complete_home_game,
  -- clone_home_game, cron jobs, migrations all land here)
  IF v_role IN ('postgres','supabase_admin','service_role',
                'supabase_auth_admin','supabase_storage_admin') THEN
    RETURN NEW;
  END IF;

  -- ─────────────────────── INSERT guards ───────────────────────
  IF TG_OP = 'INSERT' THEN
    -- Status must be draft or scheduled on user-initiated creation
    IF NEW.status IS NOT NULL AND NEW.status NOT IN ('draft','scheduled') THEN
      RAISE EXCEPTION 'INVALID_INITIAL_STATUS'
        USING HINT = 'new games must start as draft or scheduled; '
                  || 'cannot INSERT with status=' || NEW.status
                  || '. Use the lifecycle RPCs to transition later.';
    END IF;

    -- Cancellation metadata must be NULL on INSERT
    IF NEW.cancelled_at IS NOT NULL
       OR NEW.cancelled_by IS NOT NULL
       OR COALESCE(trim(NEW.cancellation_reason), '') <> '' THEN
      RAISE EXCEPTION 'CANCELLATION_METADATA_ON_INSERT'
        USING HINT = 'cancelled_at, cancelled_by, cancellation_reason must be NULL '
                  || 'on new games. Use cancel_home_game RPC to cancel later.';
    END IF;

    RETURN NEW;
  END IF;

  -- ─────────────────────── UPDATE guards ───────────────────────
  IF TG_OP = 'UPDATE' THEN
    -- Check if any cancellation metadata is being changed
    IF NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
       OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
       OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason
    THEN
      -- Only legitimate during a status→cancelled transition
      IF NOT (NEW.status = 'cancelled' AND OLD.status <> 'cancelled') THEN
        RAISE EXCEPTION 'CANCELLATION_METADATA_WITHOUT_TRANSITION'
          USING HINT = 'cancelled_at/cancelled_by/cancellation_reason can only be set '
                    || 'during a status transition to cancelled. Use cancel_home_game RPC.';
      END IF;

      -- Attribution check: cancelled_by must be the caller
      IF NEW.cancelled_by IS NOT NULL AND NEW.cancelled_by <> v_caller THEN
        RAISE EXCEPTION 'CANCEL_ATTRIBUTION_FORGERY'
          USING HINT = 'cancelled_by must equal auth.uid(); '
                    || 'cannot attribute the cancellation to another user';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_game_lifecycle_transitions()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role text := current_user;
  v_new_start timestamptz;
  v_scheduled_start timestamptz;
BEGIN
  IF v_role IN ('postgres', 'supabase_admin', 'service_role',
                'supabase_auth_admin', 'supabase_storage_admin') THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'cancelled' THEN
      RAISE EXCEPTION 'GAME_STATUS_TERMINAL'
        USING HINT = 'cancelled games cannot be revived';
    END IF;
    IF OLD.status = 'completed' THEN
      RAISE EXCEPTION 'GAME_STATUS_TERMINAL'
        USING HINT = 'completed games cannot transition out of completed';
    END IF;
    IF OLD.status = 'draft' AND NEW.status NOT IN ('scheduled','cancelled') THEN
      RAISE EXCEPTION 'INVALID_GAME_TRANSITION'
        USING HINT = 'from draft, allowed next: scheduled or cancelled';
    END IF;
    IF OLD.status = 'scheduled' AND NEW.status NOT IN ('confirmed','in_progress','completed','cancelled','draft') THEN
      RAISE EXCEPTION 'INVALID_GAME_TRANSITION'
        USING HINT = 'from scheduled, allowed next: confirmed, in_progress, completed, cancelled, draft';
    END IF;
    IF OLD.status = 'confirmed' AND NEW.status NOT IN ('scheduled','in_progress','completed','cancelled') THEN
      RAISE EXCEPTION 'INVALID_GAME_TRANSITION'
        USING HINT = 'from confirmed, allowed next: scheduled, in_progress, completed, cancelled';
    END IF;
    IF OLD.status = 'in_progress' AND NEW.status NOT IN ('completed','cancelled') THEN
      RAISE EXCEPTION 'INVALID_GAME_TRANSITION'
        USING HINT = 'from in_progress, allowed next: completed or cancelled';
    END IF;

    -- Pass 36a: direct completion (scheduled/confirmed → completed) requires
    -- the game's scheduled start time to have elapsed. This prevents hosts
    -- from marking future games as completed to unlock fake reviews.
    IF OLD.status IN ('scheduled','confirmed') AND NEW.status = 'completed' THEN
      v_scheduled_start := (OLD.scheduled_date + OLD.start_time)::timestamptz;
      IF v_scheduled_start IS NULL OR v_scheduled_start > now() THEN
        RAISE EXCEPTION 'GAME_NOT_YET_STARTED'
          USING HINT = 'cannot complete a game whose scheduled start is in the future. '
                    || 'Transition through in_progress first, or wait until the scheduled start time.';
      END IF;
    END IF;
  END IF;

  IF NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date
     OR NEW.start_time  IS DISTINCT FROM OLD.start_time THEN
    IF OLD.status NOT IN ('draft','scheduled','confirmed') THEN
      RAISE EXCEPTION 'GAME_SCHEDULE_LOCKED'
        USING HINT = 'cannot change schedule on a ' || OLD.status || ' game';
    END IF;
    IF NEW.scheduled_date IS NOT NULL AND NEW.start_time IS NOT NULL THEN
      v_new_start := (NEW.scheduled_date + NEW.start_time)::timestamptz;
      IF v_new_start < now() THEN
        RAISE EXCEPTION 'GAME_SCHEDULE_PAST'
          USING HINT = 'cannot backdate schedule into the past on an active game; cancel instead';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_home_protect_identity_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_field text;
  v_old_val text;
  v_new_val text;
BEGIN
  -- No JWT → internal operation (cron, migration, trigger cascade from
  -- another trigger that's already validated). Allow.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- service_role bypass (server-side admin code paths are trusted)
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  FOREACH v_field IN ARRAY TG_ARGV LOOP
    EXECUTE format('SELECT ($1).%I::text, ($2).%I::text', v_field, v_field)
      INTO v_old_val, v_new_val
      USING OLD, NEW;

    IF v_old_val IS DISTINCT FROM v_new_val THEN
      RAISE EXCEPTION
        'Cannot change %.% after creation (was %, attempted %). '
        'Identity fields are immutable.',
        TG_TABLE_NAME, v_field, COALESCE(v_old_val,'<null>'), COALESCE(v_new_val,'<null>')
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_notify_home_game_cancelled()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_group RECORD;
    v_slug  text;
    v_rsvper RECORD;
BEGIN
    -- Only on status change TO cancelled
    IF OLD.status = 'cancelled' OR NEW.status <> 'cancelled' THEN RETURN NEW; END IF;

    SELECT * INTO v_group FROM commander_home_groups WHERE id = NEW.group_id;
    SELECT sp.slug INTO v_slug FROM social_pages sp 
     WHERE sp.linked_entity_type = 'home_group' AND sp.linked_entity_id = v_group.id::text LIMIT 1;

    FOR v_rsvper IN 
        SELECT DISTINCT user_id FROM commander_home_rsvps 
         WHERE game_id = NEW.id 
           AND response IN ('yes','maybe','waitlist')
    LOOP
        PERFORM public.fn_emit_home_notification(
            v_rsvper.user_id, 'home_game_cancelled',
            'Game cancelled: ' || COALESCE(NEW.title, v_group.name),
            COALESCE(NEW.title, 'The game') || ' on ' || NEW.scheduled_date::text || 
                ' has been cancelled' || 
                CASE WHEN NEW.cancellation_reason IS NOT NULL 
                     THEN ' - ' || NEW.cancellation_reason ELSE '' END,
            '/hub/home-games/' || COALESCE(v_slug, v_group.id::text),
            jsonb_build_object(
                'game_id', NEW.id, 'group_id', v_group.id,
                'reason', NEW.cancellation_reason
            ),
            'home_game_cancellations'
        );
    END LOOP;

    RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.auto_add_group_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF NEW.owner_id IS NULL THEN
    RAISE EXCEPTION 'commander_home_groups.owner_id cannot be NULL - '
      'the creator of a home game is always the top admin';
  END IF;

  INSERT INTO commander_home_members (
    group_id, user_id, role, status, joined_at, can_host, is_regular,
    notifications_enabled, notify_announcements, notify_new_games,
    notify_game_reminders, notify_rsvp_updates
  ) VALUES (
    NEW.id, NEW.owner_id, 'owner', 'approved', now(), true, true,
    true, true, true, true, true
  )
  ON CONFLICT (group_id, user_id) WHERE user_id IS NOT NULL
  DO UPDATE
    SET role = 'owner',
        status = 'approved',
        can_host = true,
        joined_at = COALESCE(commander_home_members.joined_at, now());

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_members_self_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_is_private boolean;
  v_is_staff   boolean;
BEGIN
  IF auth.role() = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Token-redeem path carveout: RPC set this flag immediately before
  -- INSERT/UPDATE and clears it immediately after.
  IF COALESCE(current_setting('app.hg_token_redeem_allowed', true), '') = '1' THEN
    RETURN NEW;
  END IF;

  v_is_staff := fn_home_is_group_staff(auth.uid(), NEW.group_id);
  IF v_is_staff THEN RETURN NEW; END IF;

  IF NEW.user_id = auth.uid() THEN
    IF NEW.role IS DISTINCT FROM 'member' THEN
      NEW.role := 'member';
    END IF;

    SELECT is_private INTO v_is_private
      FROM commander_home_groups WHERE id = NEW.group_id;

    IF v_is_private THEN
      NEW.status := 'pending';
    ELSE
      IF COALESCE(NEW.status, '') NOT IN ('pending', 'approved') THEN
        NEW.status := 'pending';
      END IF;
    END IF;

    IF NEW.status = 'approved' AND NEW.joined_at IS NULL THEN
      NEW.joined_at := NOW();
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_game_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rsvps int;
  v_reservations int;
  v_seats int;
  v_tables int;
BEGIN
  -- Service-role bypass (GUC-gated - cleanup scripts must opt in)
  IF COALESCE(current_setting('app.hg_skip_active_game_delete_check', true), '') = '1' THEN
    RETURN OLD;
  END IF;

  -- Completed/cancelled/ended games are OK to delete - notifications already sent
  IF OLD.status IN ('cancelled','completed','ended') THEN
    RETURN OLD;
  END IF;

  -- Count live dependencies
  SELECT COUNT(*) INTO v_rsvps
    FROM commander_home_rsvps WHERE game_id = OLD.id;
  SELECT COUNT(*) INTO v_reservations
    FROM commander_home_seat_reservations sr
    JOIN commander_home_game_tables gt ON gt.id = sr.table_id
   WHERE gt.game_id = OLD.id AND sr.status <> 'released';
  SELECT COUNT(*) INTO v_seats
    FROM commander_home_seats WHERE game_id = OLD.id AND status <> 'empty';
  SELECT COUNT(*) INTO v_tables
    FROM commander_home_game_tables WHERE game_id = OLD.id;

  IF v_rsvps + v_reservations + v_seats > 0 THEN
    RAISE EXCEPTION 'GAME_HAS_ACTIVE_STATE'
          USING HINT = 'cancel the game first (sends notifications) before deleting. '
                    || 'Dependencies: rsvps=' || v_rsvps
                    || ', reservations=' || v_reservations
                    || ', seats=' || v_seats
                    || '. Completed games can be deleted after status transition.';
  END IF;

  RETURN OLD;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enforce_home_group_field_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
    v_caller uuid := auth.uid();
    v_is_owner boolean;
BEGIN
    -- Service role bypass
    IF auth.role() = 'service_role' OR v_caller IS NULL THEN
      RETURN NEW;
    END IF;

    -- Nested-trigger bypass: when an INSERT/UPDATE/DELETE on another table
    -- fires a trigger that updates THIS table, pg_trigger_depth() > 1.
    -- Those are internal recompute paths (member_count, games_hosted,
    -- last_activity_at, etc.). Direct user UPDATE is always depth = 1.
    IF pg_trigger_depth() > 1 THEN
      RETURN NEW;
    END IF;

    v_is_owner := (NEW.owner_id = v_caller);

    -- Owner-only fields
    IF NEW.invite_code IS DISTINCT FROM OLD.invite_code
       OR NEW.club_code IS DISTINCT FROM OLD.club_code
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
    THEN
      IF NOT v_is_owner THEN
        RAISE EXCEPTION 'OWNER_ONLY_FIELD'
              USING HINT = 'only the group owner can change invite_code, '
                         || 'club_code, or is_active';
      END IF;
    END IF;

    -- Computed/immutable fields blocked for direct UPDATE by anyone
    IF NEW.member_count       IS DISTINCT FROM OLD.member_count
       OR NEW.games_hosted    IS DISTINCT FROM OLD.games_hosted
       OR NEW.share_click_count IS DISTINCT FROM OLD.share_click_count
       OR NEW.created_at      IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'IMMUTABLE_OR_COMPUTED_FIELD'
            USING HINT = 'member_count, games_hosted, share_click_count, '
                       || 'created_at are maintained by the system';
    END IF;

    RETURN NEW;
END;
$function$
;
