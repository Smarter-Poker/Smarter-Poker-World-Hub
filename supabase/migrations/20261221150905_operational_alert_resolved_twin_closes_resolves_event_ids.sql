-- ═══════════════════════════════════════════════════════════════════════════
-- TIER:         3
-- AUTHOR:       Antigravity (money-and-accounting / operational alerts)
-- AFFECTS:      public.fn_operational_alert_resolved_twin_closes_firing,
--               b_operational_alert_resolved_twin_closes_firing on public.operational_alert_events
-- IRREVERSIBLE: no (explicit paste-able ROLLBACK block included below)
--
-- WHY:
--   Trigger b_operational_alert_resolved_twin_closes_firing on
--   public.operational_alert_events previously had a WHEN filter restricted to
--   NEW.source IN ('financial-alerts-updates', 'drift-incidents-updates', 'alertmanager').
--   Every World Hub operational alert producer (worldhub.scheduled-job-watch,
--   worldhub.text-channel, worldhub.cron-health, worldhub.hetzner-silence,
--   worldhub.deploy-monitor, worldhub.trivia-money-watch, worldhub.stripe-webhook)
--   posts status = 'resolved' twins carrying payload.resolves_event_ids or
--   payload.resolves / event_key LIKE '%:resolved', leaving their prior firing
--   rows permanently stuck at status = 'firing' (e.g. rows 458870, 458982,
--   459252, 459517, and 461931).
--
-- HOW:
--   1. Pin public.fn_operational_alert_resolved_twin_closes_firing() by its
--      installed md5 before replacement.
--   2. Extend fn_operational_alert_resolved_twin_closes_firing() and the
--      WHEN clause of b_operational_alert_resolved_twin_closes_firing to close
--      matching firing rows for resolves_event_ids, payload.resolves, and
--      %:resolved twins from any source.
--   3. Reconcile recent PK-bounded (id >= 458000) resolves_event_ids twins.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_operational_alert_resolved_twin_closes_firing()'::regprocedure))
     IS DISTINCT FROM '96a62b72044990605b7e8c51b22fc1a7' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_operational_alert_resolved_twin_closes_firing changed since review (got %)',
      md5(pg_get_functiondef('public.fn_operational_alert_resolved_twin_closes_firing()'::regprocedure));
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prefix text;
  v_aid text;
  v_target_key text;
  v_resolved_at timestamptz;
BEGIN
  BEGIN
    IF NEW.status IS DISTINCT FROM 'resolved' THEN
      RETURN NULL;
    END IF;

    IF NEW.source IN ('financial-alerts-updates', 'drift-incidents-updates') THEN
      v_prefix := CASE WHEN NEW.source LIKE 'financial-alerts-%' THEN 'financial-alerts' ELSE 'drift-incidents' END;
      v_aid := split_part(NEW.event_key, ':', 1);
      UPDATE public.operational_alert_events o
         SET investigation_status = 'informational',
             investigation = coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
               'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
               'evidence', 'A later receipt of the same alert says it resolved.')
       WHERE o.id IN (SELECT f.id FROM public.operational_alert_events f
                       WHERE split_part(f.event_key, ':', 1) = v_aid
                         AND f.source IN (v_prefix || '-backfill', v_prefix || '-updates')
                         AND f.status = 'firing' AND f.investigation_status = 'new' AND f.id < NEW.id
                         AND f.severity IS DISTINCT FROM 'critical'
                       FOR UPDATE SKIP LOCKED);
      UPDATE public.operational_alert_events o
         SET status = 'resolved',
             payload = o.payload || jsonb_build_object('resolved_at', NEW.received_at, 'resolved_by_twin', NEW.id)
       WHERE o.id IN (SELECT f.id FROM public.operational_alert_events f
                       WHERE split_part(f.event_key, ':', 1) = v_aid
                         AND f.source IN (v_prefix || '-backfill', v_prefix || '-updates')
                         AND f.status = 'firing' AND f.id < NEW.id
                       FOR UPDATE SKIP LOCKED);
    ELSIF NEW.source = 'alertmanager' THEN
      UPDATE public.operational_alert_events o
         SET investigation_status = 'informational',
             investigation = coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
               'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
               'evidence', 'Alertmanager sent the resolved notice for this firing (same alertname, fingerprint, startsAt).')
       WHERE o.id IN (SELECT f.id FROM public.operational_alert_events f
                       WHERE f.source = 'alertmanager' AND f.status = 'firing' AND f.alertname = NEW.alertname
                         AND (f.payload -> 'alert') ->> 'fingerprint' = (NEW.payload -> 'alert') ->> 'fingerprint'
                         AND (f.payload -> 'alert') ->> 'startsAt' = (NEW.payload -> 'alert') ->> 'startsAt'
                         AND f.investigation_status = 'new' AND f.id < NEW.id
                       FOR UPDATE SKIP LOCKED);
    ELSIF jsonb_typeof(NEW.payload -> 'resolves_event_ids') = 'array'
       OR jsonb_typeof(NEW.payload -> 'resolves') = 'string'
       OR NEW.event_key LIKE '%:resolved' THEN
      v_resolved_at := COALESCE(
        CASE WHEN pg_input_is_valid(COALESCE(NEW.payload ->> 'resolved_at', ''), 'timestamp with time zone')
             THEN (NEW.payload ->> 'resolved_at')::timestamptz END,
        NEW.received_at
      );
      v_target_key := COALESCE(
        CASE WHEN jsonb_typeof(NEW.payload -> 'resolves') = 'string' THEN NULLIF(NEW.payload ->> 'resolves', '') END,
        CASE WHEN NEW.event_key LIKE '%:resolved' THEN NULLIF(regexp_replace(NEW.event_key, ':resolved$', ''), '') END
      );

      IF jsonb_typeof(NEW.payload -> 'resolves_event_ids') = 'array' THEN
        UPDATE public.operational_alert_events o
           SET investigation_status = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational'
                 ELSE o.investigation_status
               END,
               investigation = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
                   coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
                     'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
                     'evidence', 'A later resolved twin named this firing row in resolves_event_ids.')
                 ELSE o.investigation
               END,
               status = 'resolved',
               payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id)
         WHERE o.id IN (
           SELECT f.id
             FROM public.operational_alert_events f
            WHERE f.id IN (
                    SELECT elem::bigint
                      FROM jsonb_array_elements_text(NEW.payload -> 'resolves_event_ids') AS elem
                     WHERE elem ~ '^[0-9]{1,18}$'
                  )
              AND f.source = NEW.source
              AND f.alertname = NEW.alertname
              AND f.status = 'firing'
              AND f.id < NEW.id
            FOR UPDATE SKIP LOCKED
         );
      END IF;

      IF v_target_key IS NOT NULL THEN
        UPDATE public.operational_alert_events o
           SET investigation_status = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational'
                 ELSE o.investigation_status
               END,
               investigation = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
                   coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
                     'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
                     'evidence', 'A later resolved twin named this firing event_key.')
                 ELSE o.investigation
               END,
               status = 'resolved',
               payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id)
         WHERE o.id IN (
           SELECT f.id
             FROM public.operational_alert_events f
            WHERE f.source = NEW.source
              AND f.event_key = v_target_key
              AND f.alertname = NEW.alertname
              AND f.status = 'firing'
              AND f.id < NEW.id
            FOR UPDATE SKIP LOCKED
         );
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'resolved-twin classification skipped for inbox row %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END
$function$;

DROP TRIGGER IF EXISTS b_operational_alert_resolved_twin_closes_firing ON public.operational_alert_events;
CREATE TRIGGER b_operational_alert_resolved_twin_closes_firing
  AFTER INSERT ON public.operational_alert_events
  FOR EACH ROW
  WHEN (
    NEW.status = 'resolved'::text
    AND (
      NEW.source = ANY (ARRAY['financial-alerts-updates'::text, 'drift-incidents-updates'::text, 'alertmanager'::text])
      OR jsonb_typeof(NEW.payload -> 'resolves_event_ids') = 'array'
      OR jsonb_typeof(NEW.payload -> 'resolves') = 'string'
      OR NEW.event_key LIKE '%:resolved'
    )
  )
  EXECUTE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing();

DO $reconcile$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT e.id, e.source, e.alertname, e.received_at, e.payload
      FROM public.operational_alert_events e
     WHERE e.id >= 458000
       AND e.status = 'resolved'
       AND jsonb_typeof(e.payload -> 'resolves_event_ids') = 'array'
     ORDER BY e.id
  LOOP
    UPDATE public.operational_alert_events o
       SET investigation_status = CASE
             WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational'
             ELSE o.investigation_status
           END,
           investigation = CASE
             WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
               coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
                 'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', r.id,
                 'evidence', 'A later resolved twin named this firing row in resolves_event_ids.')
             ELSE o.investigation
           END,
           status = 'resolved',
           payload = o.payload || jsonb_build_object(
             'resolved_at', COALESCE(
               CASE WHEN pg_input_is_valid(COALESCE(r.payload ->> 'resolved_at', ''), 'timestamp with time zone')
                    THEN (r.payload ->> 'resolved_at')::timestamptz END,
               r.received_at
             ),
             'resolved_by_twin', r.id
           )
     WHERE o.id IN (
       SELECT f.id
         FROM public.operational_alert_events f
        WHERE f.id IN (
                SELECT elem::bigint
                  FROM jsonb_array_elements_text(r.payload -> 'resolves_event_ids') AS elem
                 WHERE elem ~ '^[0-9]{1,18}$'
              )
          AND f.source = r.source
          AND f.alertname = r.alertname
          AND f.status = 'firing'
          AND f.id < r.id
        FOR UPDATE SKIP LOCKED
     );
  END LOOP;
END
$reconcile$;

DO $post$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
     WHERE t.tgrelid = 'public.operational_alert_events'::regclass
       AND t.tgname = 'b_operational_alert_resolved_twin_closes_firing'
       AND t.tgenabled = 'O'
       AND pg_get_triggerdef(t.oid) LIKE '%resolves_event_ids%'
  ) THEN
    RAISE EXCEPTION 'post-apply verification failed: b_operational_alert_resolved_twin_closes_firing missing resolves_event_ids';
  END IF;
END
$post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════════
-- ROLLBACK (Tier 3 — paste as a new forward revert migration if needed)
-- ═══════════════════════════════════════════════════════════════════════════
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- SET LOCAL statement_timeout = '20s';
-- DROP TRIGGER IF EXISTS b_operational_alert_resolved_twin_closes_firing ON public.operational_alert_events;
-- CREATE TRIGGER b_operational_alert_resolved_twin_closes_firing
--   AFTER INSERT ON public.operational_alert_events
--   FOR EACH ROW
--   WHEN (
--     NEW.status = 'resolved'::text
--     AND NEW.source = ANY (ARRAY['financial-alerts-updates'::text, 'drift-incidents-updates'::text, 'alertmanager'::text])
--   )
--   EXECUTE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing();
-- -- Re-apply predecessor body of public.fn_operational_alert_resolved_twin_closes_firing() (md5 96a62b72044990605b7e8c51b22fc1a7).
-- COMMIT;
