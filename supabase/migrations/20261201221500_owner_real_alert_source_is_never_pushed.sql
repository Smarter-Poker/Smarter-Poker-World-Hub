-- @live-proof: position('owner-real-alert' in pg_get_functiondef('public.fn_is_platform_operational_alert(text,text,jsonb)'::regprocedure)) > 0 AND position('n.id=NEW.related_entity_id' in pg_get_functiondef('public.fn_platform_push_recipient_guard()'::regprocedure)) > 0
-- 20261201221500_owner_real_alert_source_is_never_pushed.sql
--
-- TIER 2: notification routing only. No game, wallet, ledger, seat or
-- accounting row is read or written. Rows already in push_outbox are history
-- and are not touched.
--
-- WHAT WAS WRONG (read from rows, 2026-12-01):
-- Dan, 2026-10-09 and 2026-10-31: operational alerts go to Production Alerts
-- and are never pushed to his phone; the in-app notification stays, only the
-- device push is skipped. The push guard public.fn_platform_push_recipient_guard
-- enforces that with public.fn_is_platform_operational_alert(event, title,
-- '{}'), and for a 'system' row that test is a fixed TITLE list.
--
-- Club Arena's public.fn_ca_a_real_alert_reaches_the_owner() raises a 'system'
-- notification whose title comes from a CASE over fn_ca_owner_page_kind, and
-- every one carries data.source = 'owner-real-alert'. The CASE has grown to
-- eight titles; the guard's list knows three (Tables Have Stopped Dealing,
-- Engine Restart Storm, Money Check Failed). So these reached the owner's
-- phone, push_outbox status 'sent', in the ten days to 2026-12-01:
--     'Unintended Delay Between Hands'  (kind hand_delay)
--     'Merged Migration Not Installed'  (kind migrations)
--     'Engine Update Missed At 4 AM'    (kind releases)
--     '4 AM Engine Update At Risk'      (kind cutover_readiness)
-- while the three listed titles in the same window were skipped with
-- failure_reason 'routed_to_production_alerts'. Latest: 2026-12-01 19:31Z.
--
-- ROOT CAUSE: the guard classifies by a title list kept in a different
-- repository from the code that invents the titles, and it throws away the
-- notification's data ('{}'), which carries the one stable marker. Every new
-- owner page kind re-opens the hole (draft #2872 added three titles; a fourth
-- and fifth shipped since).
--
-- THE FIX (two guarded anchor amendments of the live definitions, same
-- pattern as every routing amendment: each anchor must occur exactly once, a
-- replay is a no-op, owner and ACL are kept by CREATE OR REPLACE, and the
-- result is read back before COMMIT):
--  1. fn_is_platform_operational_alert: a 'system' row whose data.source is
--     'owner-real-alert' is operational, whatever its title.
--  2. fn_platform_push_recipient_guard: classifies with the data of the
--     notification the push was mirrored from (push_outbox.related_entity_id =
--     notifications.id, same recipient) instead of '{}'. A push with no source
--     notification keeps the old behaviour exactly.
-- Side effect, intended: fn_notification_delivery_guard already passes
-- NEW.data, so an owner-real-alert addressed to anyone but the platform alert
-- recipient is dropped (owner, 2026-11-09: one recipient for operational
-- information). The only active senior platform recipient is the owner.
-- The owner's in-app row is unchanged: fn_is_owner_operational_notification
-- is deliberately not touched.
--
-- Proved in production 2026-12-01 by a self-aborting DO block compiling both
-- amended definitions into pg_temp and raising (nothing committed).
-- Regression: __tests__/owner-real-alert-source-never-pushed.test.mjs.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
DO $migration$
DECLARE
  v_cls regprocedure := 'public.fn_is_platform_operational_alert(text,text,jsonb)'::regprocedure;
  v_grd regprocedure := 'public.fn_platform_push_recipient_guard()'::regprocedure;
  v_def text;
  v_cls_anchor text := $a$OR p_title ~ '^Horse Fleet (Alert|Recovered): '$a$;
  v_cls_add text := $a$OR p_title ~ '^Horse Fleet (Alert|Recovered): '
 OR (jsonb_typeof(p_data)='object' AND p_data->>'source'='owner-real-alert')$a$;
  v_grd_anchor text := $a$public.fn_is_platform_operational_alert(NEW.event,NEW.title,'{}'::jsonb)$a$;
  v_grd_add text := $a$public.fn_is_platform_operational_alert(NEW.event,NEW.title,
      COALESCE((SELECT n.data FROM public.notifications n
                 WHERE n.id=NEW.related_entity_id AND n.user_id IS NOT DISTINCT FROM NEW.recipient_user_id),'{}'::jsonb))$a$;
BEGIN
  v_def := pg_get_functiondef(v_cls);
  IF position($a$p_data->>'source'='owner-real-alert'$a$ IN v_def) = 0 THEN
    IF (length(v_def) - length(replace(v_def, v_cls_anchor, ''))) / length(v_cls_anchor) <> 1 THEN
      RAISE EXCEPTION 'fn_is_platform_operational_alert: expected exactly one Horse Fleet title rule to amend';
    END IF;
    EXECUTE replace(v_def, v_cls_anchor, v_cls_add);
  END IF;

  v_def := pg_get_functiondef(v_grd);
  IF position('n.id=NEW.related_entity_id' IN v_def) = 0 THEN
    IF (length(v_def) - length(replace(v_def, v_grd_anchor, ''))) / length(v_grd_anchor) <> 1 THEN
      RAISE EXCEPTION 'fn_platform_push_recipient_guard: expected exactly one classifier call to amend';
    END IF;
    EXECUTE replace(v_def, v_grd_anchor, v_grd_add);
  END IF;

  IF NOT (public.fn_is_platform_operational_alert('system', 'Unintended Delay Between Hands', '{"source":"owner-real-alert"}'::jsonb)
      AND public.fn_is_platform_operational_alert('system', 'A Title Nobody Has Invented Yet', '{"source":"owner-real-alert"}'::jsonb)
      AND public.fn_is_platform_operational_alert('system', 'Money Check Failed', '{}'::jsonb)
      AND NOT public.fn_is_platform_operational_alert('new_message', 'x', '{"source":"owner-real-alert"}'::jsonb)
      AND NOT public.fn_is_platform_operational_alert('system', 'Weekly Rakeback: Statements Sent', '{"source":"weekly-payout-owner-update"}'::jsonb)
      AND NOT public.fn_is_platform_operational_alert('system', 'Daily Digest: 1 Signups', '[]'::jsonb)) THEN
    RAISE EXCEPTION 'fn_is_platform_operational_alert: owner-real-alert source did not classify as operational';
  END IF;
  IF position('n.id=NEW.related_entity_id' IN pg_get_functiondef(v_grd)) = 0 THEN
    RAISE EXCEPTION 'fn_platform_push_recipient_guard: source notification data is not read';
  END IF;
END
$migration$;
COMMIT;
