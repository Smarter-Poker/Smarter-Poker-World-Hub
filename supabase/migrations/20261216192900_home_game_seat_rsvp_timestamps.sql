-- Tier 2. Authenticated seat changes failed with SYSTEM_ONLY_FIELD on
-- existing RSVPs. Keep the field guard and let PostgreSQL own the timestamp.
-- Pins preserve the live caller, waitlist, materialized-seat and race checks.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.rpc_hg_release_seat(uuid)'::regprocedure))
   IS DISTINCT FROM '413d1d699f720855444f3c4a9b714c74' THEN RAISE EXCEPTION 'rpc_hg_release_seat(uuid) drift'; END IF;
 IF md5(pg_get_functiondef('public.rpc_hg_change_seat(uuid,integer)'::regprocedure))
   IS DISTINCT FROM '95cf9571249c790fb2b0ddf46fb432e3' THEN RAISE EXCEPTION 'rpc_hg_change_seat(uuid,integer) drift'; END IF;
 IF md5(pg_get_functiondef('public.rpc_hg_claim_seat(uuid,integer,boolean)'::regprocedure))
   IS DISTINCT FROM '7841e259287460f609af173aa6e4086c' THEN RAISE EXCEPTION 'rpc_hg_claim_seat(uuid,integer,boolean) drift'; END IF;
 IF md5(pg_get_functiondef('public.rpc_hg_host_claim_for_member(uuid,integer,uuid)'::regprocedure))
   IS DISTINCT FROM '47ad6fa8b116932e5b512591ebf3df7e' THEN RAISE EXCEPTION 'rpc_hg_host_claim_for_member(uuid,integer,uuid) drift'; END IF;
END $pre$;

-- BEFORE triggers run by name, after trg_enforce_home_rsvp_field_permissions.
CREATE TRIGGER trg_touch_updated_at BEFORE UPDATE ON public.commander_home_rsvps
FOR EACH ROW EXECUTE FUNCTION public.fn_touch_updated_at();

CREATE OR REPLACE FUNCTION public.rpc_hg_release_seat(p_reservation_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id       uuid := auth.uid();
  v_res           RECORD;
  v_fallback_seat integer;
  v_updated_count int;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  SELECT r.*, t.game_id, t.status AS table_status
    INTO v_res
    FROM public.commander_home_seat_reservations r
    JOIN public.commander_home_game_tables t ON t.id = r.table_id
   WHERE r.id = p_reservation_id;
  IF v_res.id IS NULL THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND'; END IF;

  IF v_res.user_id IS DISTINCT FROM v_user_id
     AND v_res.claimed_by_user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'NOT_YOUR_RESERVATION';
  END IF;

  IF v_res.status NOT IN ('reserved','seated') THEN
    RAISE EXCEPTION 'RESERVATION_ALREADY_INACTIVE' USING HINT = v_res.status;
  END IF;

  -- BUG-4 fix: status-guarded UPDATE (TOCTOU-safe).
  UPDATE public.commander_home_seat_reservations
     SET status = 'released', released_at = now()
   WHERE id = p_reservation_id
     AND status IN ('reserved','seated');
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  IF v_updated_count = 0 THEN
    RAISE EXCEPTION 'RESERVATION_ALREADY_INACTIVE'
      USING HINT = 'reservation was just released by another path';
  END IF;

  -- BUG-1 fix: if table is running (reservation was 'seated'), the
  -- live seat must also be cleared or the Commander tablet view shows
  -- the released player still at the table.
  IF v_res.status = 'seated' THEN
    DELETE FROM public.commander_home_seats
     WHERE reservation_id = p_reservation_id;
  END IF;

  -- Shadow-write only for real-user (non-guest) seats.
  IF v_res.is_guest = false AND v_res.user_id IS NOT NULL THEN
    SELECT r2.seat_number
      INTO v_fallback_seat
      FROM public.commander_home_seat_reservations r2
      JOIN public.commander_home_game_tables t2 ON t2.id = r2.table_id
     WHERE t2.game_id = v_res.game_id
       AND r2.user_id = v_res.user_id
       AND r2.status IN ('reserved','seated')
       AND r2.id <> p_reservation_id
     ORDER BY r2.created_at ASC
     LIMIT 1;

    IF v_fallback_seat IS NOT NULL THEN
      UPDATE public.commander_home_rsvps
         SET seat_number = v_fallback_seat
       WHERE game_id = v_res.game_id
         AND user_id = v_res.user_id;
    ELSE
      UPDATE public.commander_home_rsvps
         SET response     = 'no',
             seat_number  = NULL
       WHERE game_id = v_res.game_id
         AND user_id = v_res.user_id;
    END IF;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.rpc_hg_change_seat(p_reservation_id uuid, p_new_seat_number integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id  uuid := auth.uid();
  v_preview  RECORD;
  v_updated  RECORD;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  SELECT r.id, r.seat_number, r.status, r.user_id, r.claimed_by_user_id,
         r.table_id, r.is_guest, r.member_id,
         t.max_seats, t.game_id,
         g.status AS game_status
    INTO v_preview
    FROM public.commander_home_seat_reservations r
    JOIN public.commander_home_game_tables t ON t.id = r.table_id
    JOIN public.commander_home_games g       ON g.id = t.game_id
   WHERE r.id = p_reservation_id;
  IF v_preview.id IS NULL THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND'; END IF;

  -- FIX 1: parent game must still be live. Table status is intentionally NOT
  -- gated - moving seats on a running table is supported (see BUG-1 below).
  IF v_preview.game_status IS NOT NULL
     AND v_preview.game_status IN ('cancelled','completed') THEN
    RAISE EXCEPTION 'GAME_NOT_ACTIVE' USING HINT = v_preview.game_status;
  END IF;

  IF v_preview.user_id IS DISTINCT FROM v_user_id
     AND v_preview.claimed_by_user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'NOT_YOUR_RESERVATION';
  END IF;

  IF v_preview.status NOT IN ('reserved','seated') THEN
    RAISE EXCEPTION 'RESERVATION_INACTIVE';
  END IF;

  IF p_new_seat_number < 1 OR p_new_seat_number > v_preview.max_seats THEN
    RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS';
  END IF;

  IF p_new_seat_number = v_preview.seat_number THEN
    RETURN p_reservation_id;
  END IF;

  -- FIX 3: map the seat-lock race to a domain error.
  BEGIN
    UPDATE public.commander_home_seat_reservations
       SET seat_number = p_new_seat_number,
           updated_at  = now()
     WHERE id = p_reservation_id
       AND status IN ('reserved','seated')
       AND (user_id = v_user_id OR claimed_by_user_id = v_user_id)
    RETURNING id, table_id, seat_number, user_id, is_guest, status
         INTO v_updated;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'SEAT_TAKEN';
  END;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVATION_INACTIVE'
      USING HINT = 'reservation was just released or reassigned';
  END IF;

  -- BUG-1 fix: if reservation was 'seated' (table running), sync the
  -- live seat map too. commander_home_seats has its own (table_id,
  -- seat_number) unique-index so this will error cleanly if the target
  -- seat is already occupied there - which in practice cannot happen
  -- because the reservations unique-index already blocked it.
  --
  -- FIX 2: also bump updated_at. Without it, realtime subscribers that
  -- order or diff on updated_at never observe a seat move and the
  -- Commander tablet view shows the player in their old seat.
  IF v_updated.status = 'seated' THEN
    BEGIN
      UPDATE public.commander_home_seats
         SET seat_number = p_new_seat_number,
             updated_at  = now()
       WHERE reservation_id = p_reservation_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'SEAT_TAKEN';
    END;
  END IF;

  -- Shadow-write to rsvps: only if it was pointing at the OLD seat.
  IF v_updated.is_guest = false AND v_updated.user_id IS NOT NULL THEN
    UPDATE public.commander_home_rsvps
       SET seat_number = v_updated.seat_number
     WHERE game_id    = v_preview.game_id
       AND user_id    = v_updated.user_id
       AND seat_number IS NOT DISTINCT FROM v_preview.seat_number;
  END IF;

  RETURN p_reservation_id;
END $function$;

CREATE OR REPLACE FUNCTION public.rpc_hg_claim_seat(p_table_id uuid, p_seat_number integer, p_is_guest boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id        uuid := auth.uid();
  v_table          RECORD;
  v_group_id       uuid;
  v_reservation_id uuid;
  v_caller_name    text;
  v_guest_name     text;
  v_existing_rsvp  text;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  -- Pull the parent game's status and capacity alongside the table.
  SELECT t.id, t.game_id, t.status, t.max_seats,
         g.group_id, g.status AS game_status
    INTO v_table
    FROM public.commander_home_game_tables t
    JOIN public.commander_home_games g ON g.id = t.game_id
   WHERE t.id = p_table_id;

  IF v_table.id IS NULL THEN RAISE EXCEPTION 'TABLE_NOT_FOUND'; END IF;

  -- FIX 1: the parent game must still be live. Table status alone is not
  -- sufficient - the two are independent enums with no cascade.
  IF v_table.game_status IS NOT NULL
     AND v_table.game_status IN ('cancelled','completed') THEN
    RAISE EXCEPTION 'GAME_NOT_ACTIVE' USING HINT = v_table.game_status;
  END IF;

  IF v_table.status <> 'open_for_rsvp' THEN
    RAISE EXCEPTION 'TABLE_NOT_OPEN' USING HINT = v_table.status;
  END IF;
  IF p_seat_number < 1 OR p_seat_number > v_table.max_seats THEN
    RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS';
  END IF;

  v_group_id := v_table.group_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.commander_home_members
     WHERE group_id = v_group_id AND user_id = v_user_id AND status = 'approved'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.commander_home_groups
     WHERE id = v_group_id AND owner_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER';
  END IF;

  -- FIX 2: never let a seat claim overwrite a host-set waitlist/decline.
  SELECT response INTO v_existing_rsvp
    FROM public.commander_home_rsvps
   WHERE game_id = v_table.game_id AND user_id = v_user_id;

  IF v_existing_rsvp IN ('waitlist','no') THEN
    RAISE EXCEPTION 'WAITLISTED_CANNOT_SELF_SEAT' USING HINT = v_existing_rsvp;
  END IF;

  IF p_is_guest THEN
    -- BUG-2 fix: truncate caller display name so "{name} + Guest" never
    -- exceeds the 120-char guest_name CHECK constraint. 112 = 120 - 8
    -- (length of " + Guest").
    v_caller_name := LEFT(public.fn_hg_caller_display_name(v_user_id), 112);
    v_guest_name := v_caller_name || ' + Guest';
    BEGIN
      INSERT INTO public.commander_home_seat_reservations
        (table_id, seat_number, user_id, guest_name, is_guest, claimed_by_user_id, status)
      VALUES (p_table_id, p_seat_number, NULL, v_guest_name, true, v_user_id, 'reserved')
      RETURNING id INTO v_reservation_id;
    EXCEPTION WHEN unique_violation THEN
      -- FIX 3: map the storage-layer guards to domain errors.
      IF SQLERRM LIKE '%one_guest_per_user_per_table%' THEN
        RAISE EXCEPTION 'GUEST_ALREADY_CLAIMED';
      ELSE
        RAISE EXCEPTION 'SEAT_TAKEN';
      END IF;
    END;
  ELSE
    BEGIN
      INSERT INTO public.commander_home_seat_reservations
        (table_id, seat_number, user_id, is_guest, claimed_by_user_id, status)
      VALUES (p_table_id, p_seat_number, v_user_id, false, v_user_id, 'reserved')
      RETURNING id INTO v_reservation_id;
    EXCEPTION WHEN unique_violation THEN
      IF SQLERRM LIKE '%user_table_active%' THEN
        RAISE EXCEPTION 'ALREADY_AT_TABLE';
      ELSE
        RAISE EXCEPTION 'SEAT_TAKEN';
      END IF;
    END;

    INSERT INTO public.commander_home_rsvps
      (game_id, user_id, response, seat_number, is_confirmed, responded_at)
    VALUES (v_table.game_id, v_user_id, 'yes', p_seat_number, false, now())
    ON CONFLICT (game_id, user_id) DO UPDATE
      SET response = 'yes',
          seat_number = EXCLUDED.seat_number,
          responded_at = now()
      -- Belt-and-braces on FIX 2: even under a concurrent host update, never
      -- flip a waitlist/decline to 'yes' via this path.
      WHERE public.commander_home_rsvps.response NOT IN ('waitlist','no');
  END IF;

  RETURN v_reservation_id;
END $function$;

CREATE OR REPLACE FUNCTION public.rpc_hg_host_claim_for_member(p_table_id uuid, p_seat_number integer, p_member_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_table record;
  v_member record;
  v_reservation_id uuid;
  v_name_for_guest text;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  SELECT t.id, t.game_id, t.status, t.max_seats, g.group_id, h.owner_id
    INTO v_table
    FROM public.commander_home_game_tables t
    JOIN public.commander_home_games g ON g.id = t.game_id
    JOIN public.commander_home_groups h ON h.id = g.group_id
   WHERE t.id = p_table_id
   FOR UPDATE OF t, h;
  IF v_table.id IS NULL THEN RAISE EXCEPTION 'TABLE_NOT_FOUND'; END IF;
  IF v_table.status NOT IN ('open_for_rsvp', 'running') THEN
    RAISE EXCEPTION 'TABLE_NOT_CLAIMABLE';
  END IF;
  IF p_seat_number < 1 OR p_seat_number > v_table.max_seats THEN
    RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS';
  END IF;

  IF NOT public.fn_home_is_group_staff(v_user_id, v_table.group_id)
     AND v_table.owner_id <> v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_STAFF';
  END IF;

  SELECT id, group_id, user_id, display_name, is_roster_only, status
    INTO v_member
    FROM public.commander_home_members
   WHERE id = p_member_id
   FOR UPDATE;
  IF v_member.id IS NULL THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;
  IF v_member.group_id <> v_table.group_id THEN
    RAISE EXCEPTION 'MEMBER_WRONG_GROUP';
  END IF;
  IF v_member.status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'MEMBER_NOT_APPROVED'
      USING ERRCODE = '42501',
            HINT = 'current membership status is ' || coalesce(v_member.status, 'NULL');
  END IF;

  IF coalesce(v_member.is_roster_only, false) THEN
    IF v_member.user_id IS NOT NULL THEN
      RAISE EXCEPTION 'ROSTER_MEMBER_IDENTITY_INVALID';
    END IF;

    v_name_for_guest := v_member.display_name;
    INSERT INTO public.commander_home_seat_reservations
      (table_id, seat_number, user_id, member_id, guest_name,
       is_guest, claimed_by_user_id, status)
    VALUES (p_table_id, p_seat_number, NULL, p_member_id, v_name_for_guest,
            false, v_user_id, 'reserved')
    RETURNING id INTO v_reservation_id;
  ELSE
    IF v_member.user_id IS NULL THEN
      RAISE EXCEPTION 'REGISTERED_MEMBER_IDENTITY_REQUIRED';
    END IF;

    INSERT INTO public.commander_home_seat_reservations
      (table_id, seat_number, user_id, member_id,
       is_guest, claimed_by_user_id, status)
    VALUES (p_table_id, p_seat_number, v_member.user_id, p_member_id,
            false, v_user_id, 'reserved')
    RETURNING id INTO v_reservation_id;

    INSERT INTO public.commander_home_rsvps
      (game_id, user_id, response, seat_number, is_confirmed, responded_at)
    VALUES (v_table.game_id, v_member.user_id, 'yes', p_seat_number, true, now())
    ON CONFLICT (game_id, user_id) DO UPDATE
      SET response = 'yes', seat_number = EXCLUDED.seat_number,
          is_confirmed = true, responded_at = now();
  END IF;

  RETURN v_reservation_id;
END;
$function$;

DO $verify$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.commander_home_rsvps'::regclass
   AND tgname='trg_touch_updated_at' AND tgenabled='O') THEN RAISE EXCEPTION 'RSVP timestamp trigger missing'; END IF;
END $verify$;
COMMIT;
