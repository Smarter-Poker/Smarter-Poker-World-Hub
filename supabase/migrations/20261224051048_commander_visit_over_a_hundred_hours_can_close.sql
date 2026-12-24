-- ============================================================================
-- 20261224051048_commander_visit_over_a_hundred_hours_can_close.sql
--
-- NOT INSTALLED when written (2026-12-24). Hold: migration.
--
-- FAULT: Club Commander cannot check a player out once that player's visits at
--   the venue average 100 hours or more. The update fails with 22003 "numeric
--   field overflow" and the visit stays open. Seen at 03:50:45, 03:50:49 and
--   04:51:12 UTC on 2026-12-24 in the Commander Floor Sandbox (venue 3711),
--   after 20261224033943 repaired the previous fault on the same button.
--
-- ROOT CAUSE: commander_player_stats.avg_session_hours and
--   longest_session_hours are numeric(4,2), which holds at most 99.99. A visit
--   that was never closed is hundreds of hours long. The player's first visit
--   is stored (that path writes only total_hours); every later check-out then
--   writes the average and is refused, until the average falls below 100.
--   session_hours in the trigger function has the same kind of limit, at
--   9,999.99 hours.
--
-- FIX: both columns, and the variable, take the width total_hours already has.
--   The scale does not change, so PostgreSQL does not rewrite the table.
--   The function body is otherwise word for word what is live.
--
-- AFFECTS: commander_player_stats (1 row), update_player_stats_from_session().
--   No visit, player or money row is written.
-- ROLLBACK: put numeric(4,2) and DECIMAL(6,2) back; the ALTER is refused while
--   any stored value is 100 or more.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

DO $preflight$
DECLARE v_md5 text := md5(pg_get_functiondef('public.update_player_stats_from_session()'::regprocedure));
BEGIN
  IF v_md5 <> '2541ca21eceeef89d5e074312f2eb399' THEN
    RAISE EXCEPTION 'update_player_stats_from_session changed since it was read (md5 %)', v_md5;
  END IF;
END
$preflight$;

ALTER TABLE public.commander_player_stats
  ALTER COLUMN avg_session_hours TYPE numeric(10,2),
  ALTER COLUMN longest_session_hours TYPE numeric(10,2);

CREATE OR REPLACE FUNCTION public.update_player_stats_from_session()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  session_hours DECIMAL(10,2);
BEGIN
  IF NEW.status != 'completed' OR NEW.total_time_minutes IS NULL THEN
    RETURN NEW;
  END IF;
  session_hours := NEW.total_time_minutes / 60.0;
  INSERT INTO commander_player_stats (
    venue_id, player_id, first_visit, last_visit, total_visits,
    total_hours, total_buyin, total_cashout
  )
  VALUES (
    NEW.venue_id, NEW.player_id, CURRENT_DATE, CURRENT_DATE, 1, session_hours,
    COALESCE(NEW.total_buyin, 0),
    0  -- BUG-21 fix: commander_player_sessions has no total_cashout column
  )
  ON CONFLICT (venue_id, player_id) DO UPDATE SET
    last_visit   = CURRENT_DATE,
    total_visits = commander_player_stats.total_visits + 1,
    total_hours  = commander_player_stats.total_hours + session_hours,
    total_buyin  = commander_player_stats.total_buyin + COALESCE(NEW.total_buyin, 0),
    -- total_cashout stays at its accumulated value (no session delta)
    avg_session_hours     = (commander_player_stats.total_hours + session_hours)
                            / (commander_player_stats.total_visits + 1),
    longest_session_hours = GREATEST(commander_player_stats.longest_session_hours, session_hours),
    updated_at            = now();
  RETURN NEW;
END;
$function$;

DO $postflight$
BEGIN
  IF (SELECT count(*) FROM pg_attribute
       WHERE attrelid = 'public.commander_player_stats'::regclass
         AND attname IN ('total_hours', 'avg_session_hours', 'longest_session_hours')
         AND format_type(atttypid, atttypmod) = 'numeric(10,2)') <> 3 THEN
    RAISE EXCEPTION 'commander_player_stats hours columns do not share one width';
  END IF;
END
$postflight$;

COMMIT;
