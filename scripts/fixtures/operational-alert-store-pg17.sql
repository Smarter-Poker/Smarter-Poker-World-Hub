-- The production alert store's own rules, copied from production on 2026-12-25 for
-- throwaway PostgreSQL 17 checks: every column, every CHECK that applies to this
-- source, and the three functions that accept, address and close an alert.
-- scripts/qualify-low-chips-pg17.mjs fails if a body here is edited: it compares
-- md5(prosrc) with the value read from production.
CREATE TABLE public.operational_alert_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL CHECK (length(source) BETWEEN 1 AND 120),
  event_key text NOT NULL CHECK (length(event_key) BETWEEN 1 AND 512),
  alertname text NOT NULL CHECK (length(alertname) BETWEEN 1 AND 240),
  status text NOT NULL CHECK (status = ANY (ARRAY['firing'::text, 'resolved'::text, 'info'::text])),
  severity text NOT NULL CHECK (length(severity) BETWEEN 1 AND 40),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 262144),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  delivery_count bigint NOT NULL DEFAULT 1,
  investigation_status text NOT NULL DEFAULT 'new' CHECK (investigation_status = ANY (ARRAY['new'::text, 'investigating'::text, 'blocked'::text, 'verified_fixed'::text, 'historical'::text, 'test'::text, 'informational'::text])),
  investigation jsonb NOT NULL DEFAULT '{}'::jsonb,
  investigation_touched_at timestamptz,
  UNIQUE (source, event_key)
);
CREATE FUNCTION public.fn_record_operational_alert(p_source text, p_event_key text, p_alertname text, p_status text, p_severity text, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $alert_store$
DECLARE
  v_id bigint;
BEGIN
  -- A repeat firing delivery on an already-firing row bumps the receipt without
  -- rewriting first-seen evidence (only stamping target_task_id if previously
  -- absent). When the row transitions across episodes (resolved -> firing or
  -- firing -> resolved) or a :resolved twin row receives updated resolution
  -- linkage (resolves_event_ids / resolves / resolved_at / summary), the row
  -- updates its status and resolution linkage so downstream triggers close
  -- newer firing episodes and reopen recurring episodes cleanly.
  INSERT INTO public.operational_alert_events (
    source, event_key, alertname, status, severity, payload, investigation_status
  )
  VALUES (
    p_source,
    p_event_key,
    p_alertname,
    p_status,
    p_severity,
    p_payload,
    CASE WHEN p_status = 'info' AND p_severity = 'info' THEN 'informational' ELSE 'new' END
  )
  ON CONFLICT (source, event_key) DO UPDATE
  SET last_received_at = clock_timestamp(),
      delivery_count = operational_alert_events.delivery_count + 1,
      status = EXCLUDED.status,
      severity = CASE
        WHEN operational_alert_events.status = 'firing' AND EXCLUDED.status = 'firing'
          THEN operational_alert_events.severity
        ELSE EXCLUDED.severity
      END,
      alertname = CASE
        WHEN operational_alert_events.status = 'firing' AND EXCLUDED.status = 'firing'
          THEN operational_alert_events.alertname
        ELSE EXCLUDED.alertname
      END,
      investigation_status = CASE
        WHEN operational_alert_events.status = 'resolved' AND EXCLUDED.status = 'firing'
          THEN 'new'
        ELSE operational_alert_events.investigation_status
      END,
      payload = CASE
        -- Repeat firing on an active firing row: preserve original evidence; only stamp missing target_task_id.
        WHEN operational_alert_events.status = 'firing' AND EXCLUDED.status = 'firing' THEN
          CASE
            WHEN jsonb_typeof(operational_alert_events.payload) = 'object'
             AND NOT (operational_alert_events.payload ? 'target_task_id')
             AND jsonb_typeof(EXCLUDED.payload -> 'target_task_id') = 'string'
              THEN operational_alert_events.payload
                   || jsonb_build_object('target_task_id', EXCLUDED.payload -> 'target_task_id')
            ELSE operational_alert_events.payload
          END
        -- New firing episode reopening a previously resolved key: install new episode evidence, keep existing target_task_id fallback.
        WHEN operational_alert_events.status = 'resolved' AND EXCLUDED.status = 'firing' THEN
          CASE
            WHEN jsonb_typeof(EXCLUDED.payload) = 'object'
             AND NOT (EXCLUDED.payload ? 'target_task_id')
             AND jsonb_typeof(operational_alert_events.payload -> 'target_task_id') = 'string'
              THEN EXCLUDED.payload
                   || jsonb_build_object('target_task_id', operational_alert_events.payload -> 'target_task_id')
            ELSE EXCLUDED.payload
          END
        -- Resolution delivery (firing -> resolved or repeat :resolved twin): refresh resolution linkage while preserving existing destination.
        WHEN EXCLUDED.status = 'resolved'
         AND jsonb_typeof(operational_alert_events.payload) = 'object'
         AND jsonb_typeof(EXCLUDED.payload) = 'object' THEN
          (operational_alert_events.payload - 'resolves_event_ids' - 'resolves' - 'resolved_at' - 'summary')
          || (EXCLUDED.payload - 'target_task_id')
          || CASE
               WHEN operational_alert_events.payload ? 'target_task_id'
                 THEN jsonb_build_object('target_task_id', operational_alert_events.payload -> 'target_task_id')
               WHEN jsonb_typeof(EXCLUDED.payload -> 'target_task_id') = 'string'
                 THEN jsonb_build_object('target_task_id', EXCLUDED.payload -> 'target_task_id')
               ELSE '{}'::jsonb
             END
        ELSE operational_alert_events.payload
      END
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$alert_store$;
CREATE FUNCTION public.fn_operational_alert_stamp_destination()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $alert_store$
BEGIN
  IF NEW.payload IS NULL OR jsonb_typeof(NEW.payload) <> 'object' THEN
    NEW.payload := jsonb_build_object('original_payload', NEW.payload);
  END IF;
  IF NULLIF(NEW.payload->>'target_task_id', '') IS NULL THEN
    NEW.payload := NEW.payload || jsonb_build_object(
      'target_task_id', '01a09b86-5ba8-7290-8657-1041f13dd3ca');
  END IF;
  RETURN NEW;
END;
$alert_store$;
CREATE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $alert_store$
DECLARE
  v_prefix text;
  v_aid text;
  v_target_key text;
  v_resolved_at timestamptz;
  v_ep_id text;
  v_fp text;
  v_starts_at timestamptz;
BEGIN
  IF current_setting('app.in_operational_alert_twin_close', true) = '1' THEN RETURN NULL;
  END IF;
  BEGIN
    IF NEW.status IS DISTINCT FROM 'resolved' THEN RETURN NULL;
    END IF;
    PERFORM set_config('app.in_operational_alert_twin_close', '1', true);
    IF NEW.source IN ( 'financial-alerts-backfill', 'financial-alerts-updates', 'drift-incidents-backfill', 'drift-incidents-updates',
      'drift-incident-events-backfill' ) THEN
      v_prefix := CASE WHEN NEW.source LIKE 'financial-alerts-%' THEN 'financial-alerts' ELSE 'drift-incidents' END;
      v_aid := split_part(NEW.event_key, ':', 1);
      UPDATE public.operational_alert_events o SET investigation_status = 'informational',
             investigation = coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
               'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
               'root_cause_verified', false, 'evidence', 'A later receipt of the same alert says it resolved.') WHERE o.id IN ( SELECT f.id
           FROM public.operational_alert_events f
          WHERE f.source IN (v_prefix || '-backfill', v_prefix || '-updates', 'drift-incident-events-backfill')
            AND (v_prefix = 'drift-incidents' OR f.source <> 'drift-incident-events-backfill') AND f.alertname = NEW.alertname
            AND f.status = 'firing' AND (f.event_key = v_aid OR (f.event_key >= v_aid || ':' AND f.event_key < v_aid || ';'))
            AND split_part(f.event_key, ':', 1) = v_aid AND f.investigation_status = 'new' AND f.id <> NEW.id
            AND f.severity IS DISTINCT FROM 'critical' FOR UPDATE SKIP LOCKED );
      UPDATE public.operational_alert_events o SET status = 'resolved', payload = o.payload || jsonb_build_object(
               'resolved_at', COALESCE(NEW.last_received_at, NEW.received_at), 'resolved_by_twin', NEW.id, 'root_cause_verified', false )
       WHERE o.id IN ( SELECT f.id FROM public.operational_alert_events f
          WHERE f.source IN (v_prefix || '-backfill', v_prefix || '-updates', 'drift-incident-events-backfill')
            AND (v_prefix = 'drift-incidents' OR f.source <> 'drift-incident-events-backfill') AND f.alertname = NEW.alertname
            AND f.status = 'firing' AND (f.event_key = v_aid OR (f.event_key >= v_aid || ':' AND f.event_key < v_aid || ';'))
            AND split_part(f.event_key, ':', 1) = v_aid AND f.id <> NEW.id FOR UPDATE SKIP LOCKED );
    ELSIF NEW.source IN ('engine-alerts-backfill', 'engine-alerts-updates') THEN
      v_resolved_at := COALESCE(NEW.last_received_at, NEW.received_at);
      v_aid := split_part(NEW.event_key, ':', 1);
      v_ep_id := NULLIF(btrim(NEW.payload #>> '{original_event,labels,engine_alert_episode_id}'), '');
      v_fp := NULLIF(btrim(NEW.payload #>> '{original_event,fingerprint}'), '');
      v_starts_at := CASE WHEN pg_input_is_valid(COALESCE(NEW.payload #>> '{original_event,starts_at}', ''), 'timestamp with time zone')
        THEN (NEW.payload #>> '{original_event,starts_at}')::timestamptz END;
      IF v_ep_id IS NOT NULL OR v_fp IS NOT NULL OR v_aid <> '' THEN UPDATE public.operational_alert_events o SET investigation_status = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational' ELSE o.investigation_status
               END, investigation = CASE WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
                   coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object( 'closed_by', 'alert-quality-rule-2026-10-31',
                     'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id, 'root_cause_verified', false,
                     'evidence', 'Engine alerts recorded a resolved notice for this episode or fingerprint.' ) ELSE o.investigation END,
               status = 'resolved',
               payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id, 'root_cause_verified', false)
         WHERE o.id IN ( SELECT f.id FROM public.operational_alert_events f WHERE f.source IN ('engine-alerts-backfill', 'engine-alerts-updates')
              AND f.status = 'firing' AND f.alertname = NEW.alertname AND f.id <> NEW.id AND (
                (v_aid <> '' AND split_part(f.event_key, ':', 1) = v_aid) OR ( v_ep_id IS NOT NULL
                  AND NULLIF(btrim(f.payload #>> '{original_event,labels,engine_alert_episode_id}'), '') = v_ep_id ) OR ( v_fp IS NOT NULL
                  AND NULLIF(btrim(f.payload #>> '{original_event,fingerprint}'), '') = v_fp AND f.received_at <= v_resolved_at AND (
                    v_starts_at IS NULL
                    OR NOT pg_input_is_valid(COALESCE(f.payload #>> '{original_event,starts_at}', ''), 'timestamp with time zone')
                    OR (f.payload #>> '{original_event,starts_at}')::timestamptz <= v_starts_at ) ) ) FOR UPDATE SKIP LOCKED );
      END IF;
    ELSIF NEW.source = 'alertmanager' THEN v_resolved_at := COALESCE(NEW.last_received_at, NEW.received_at);
      UPDATE public.operational_alert_events o SET investigation_status = 'informational',
             investigation = coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
               'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
               'root_cause_verified', false,
               'evidence', 'Alertmanager sent a resolved notice for this alertname and fingerprint at or after its firing episode.')
       WHERE o.id IN (SELECT f.id FROM public.operational_alert_events f
                       WHERE f.source = 'alertmanager' AND f.status = 'firing' AND f.alertname = NEW.alertname
                         AND (f.payload -> 'alert') ->> 'fingerprint' = (NEW.payload -> 'alert') ->> 'fingerprint'
                         AND (NEW.payload -> 'alert') ->> 'fingerprint' <> '' AND f.received_at <= v_resolved_at AND (
                           (f.payload -> 'alert') ->> 'startsAt' IS NULL OR (NEW.payload -> 'alert') ->> 'startsAt' IS NULL
                           OR (f.payload -> 'alert') ->> 'startsAt' <= (NEW.payload -> 'alert') ->> 'startsAt' )
                         AND f.investigation_status = 'new' AND f.id <> NEW.id AND f.severity IS DISTINCT FROM 'critical'
                       FOR UPDATE SKIP LOCKED);
      UPDATE public.operational_alert_events o SET status = 'resolved',
             payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id, 'root_cause_verified', false)
       WHERE o.id IN (SELECT f.id FROM public.operational_alert_events f
                       WHERE f.source = 'alertmanager' AND f.status = 'firing' AND f.alertname = NEW.alertname
                         AND (f.payload -> 'alert') ->> 'fingerprint' = (NEW.payload -> 'alert') ->> 'fingerprint'
                         AND (NEW.payload -> 'alert') ->> 'fingerprint' <> '' AND f.received_at <= v_resolved_at AND (
                           (f.payload -> 'alert') ->> 'startsAt' IS NULL OR (NEW.payload -> 'alert') ->> 'startsAt' IS NULL
                           OR (f.payload -> 'alert') ->> 'startsAt' <= (NEW.payload -> 'alert') ->> 'startsAt' ) AND f.id <> NEW.id
                       FOR UPDATE SKIP LOCKED);
    END IF;
    IF jsonb_typeof(NEW.payload -> 'resolves_event_ids') = 'array' OR jsonb_typeof(NEW.payload -> 'resolves') = 'string'
       OR NEW.event_key LIKE '%:resolved' OR NEW.source IN ( 'club-arena.post-deploy-e2e', 'club-arena.deploy-monitoring',
         'workers.deploy-error-poll', 'worldhub.deploy-monitor', 'engine-crash-alarm', 'workers.scraper-watchdog', 'horse-exposure-watch',
         'host-heartbeat' ) THEN v_resolved_at := COALESCE(
        CASE WHEN pg_input_is_valid(COALESCE(NEW.payload ->> 'resolved_at', ''), 'timestamp with time zone')
             THEN (NEW.payload ->> 'resolved_at')::timestamptz END, NEW.last_received_at, NEW.received_at );
      v_target_key := COALESCE( CASE WHEN jsonb_typeof(NEW.payload -> 'resolves') = 'string' THEN NULLIF(NEW.payload ->> 'resolves', '') END,
        CASE WHEN NEW.event_key LIKE '%:resolved' THEN NULLIF(regexp_replace(NEW.event_key, ':resolved$', ''), '') END
      );
      IF jsonb_typeof(NEW.payload -> 'resolves_event_ids') = 'array' THEN UPDATE public.operational_alert_events o
           SET investigation_status = CASE WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational'
                 ELSE o.investigation_status END, investigation = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
                   coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
                     'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
                     'root_cause_verified', false, 'evidence', 'A later resolved twin named this firing row in resolves_event_ids.')
                 ELSE o.investigation END, status = 'resolved',
               payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id, 'root_cause_verified', false)
         WHERE o.id IN ( SELECT f.id FROM public.operational_alert_events f WHERE f.id IN ( SELECT elem::bigint
                      FROM jsonb_array_elements_text(NEW.payload -> 'resolves_event_ids') AS elem
                     WHERE elem ~ '^[0-9]{1,18}$'
                  ) AND f.source = NEW.source AND f.alertname = NEW.alertname AND f.status = 'firing' AND f.id <> NEW.id FOR UPDATE SKIP LOCKED
         );
      END IF;
      IF v_target_key IS NOT NULL THEN UPDATE public.operational_alert_events o SET investigation_status = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational' ELSE o.investigation_status
               END, investigation = CASE WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
                   coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object(
                     'closed_by', 'alert-quality-rule-2026-10-31', 'rule', 'resolved_twin_arrived', 'resolved_twin_id', NEW.id,
                     'root_cause_verified', false, 'evidence', 'A later resolved twin named this firing event_key.') ELSE o.investigation END,
               status = 'resolved',
               payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id, 'root_cause_verified', false)
         WHERE o.id IN ( SELECT f.id FROM public.operational_alert_events f WHERE f.source = NEW.source AND f.event_key = v_target_key
              AND f.alertname = NEW.alertname AND f.status = 'firing' AND f.id <> NEW.id
              AND f.last_received_at <= GREATEST(v_resolved_at, COALESCE(NEW.last_received_at, NEW.received_at)) FOR UPDATE SKIP LOCKED );
      END IF;
      IF NEW.source IN ( 'club-arena.post-deploy-e2e', 'club-arena.deploy-monitoring', 'workers.deploy-error-poll', 'worldhub.deploy-monitor',
        'engine-crash-alarm', 'workers.scraper-watchdog', 'horse-exposure-watch', 'host-heartbeat' ) THEN
        UPDATE public.operational_alert_events o SET investigation_status = CASE
                 WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN 'informational' ELSE o.investigation_status
               END, investigation = CASE WHEN o.investigation_status = 'new' AND o.severity IS DISTINCT FROM 'critical' THEN
                   coalesce(o.investigation, '{}'::jsonb) || jsonb_build_object( 'closed_by', 'alert-quality-rule-2026-10-31',
                     'rule', 'single_stream_resolved_superseded', 'resolved_twin_id', NEW.id, 'root_cause_verified', false,
                     'evidence', 'A newer resolved event on this single-active-stream source closed prior firing episodes; cause not yet verified fixed.'
                   ) ELSE o.investigation END, status = 'resolved',
               payload = o.payload || jsonb_build_object('resolved_at', v_resolved_at, 'resolved_by_twin', NEW.id, 'root_cause_verified', false)
         WHERE o.id IN ( SELECT f.id FROM public.operational_alert_events f WHERE f.source = NEW.source AND f.alertname = NEW.alertname
              AND f.status = 'firing' AND f.id <> NEW.id
              AND f.received_at <= GREATEST(v_resolved_at, COALESCE(NEW.last_received_at, NEW.received_at)) FOR UPDATE SKIP LOCKED );
      END IF;
    END IF;
    PERFORM set_config('app.in_operational_alert_twin_close', '', true);
  EXCEPTION WHEN OTHERS THEN PERFORM set_config('app.in_operational_alert_twin_close', '', true);
    IF SQLSTATE IN ('40P01', '40001', '55P03', '57014', '53300') THEN RAISE;
    END IF;
    RAISE WARNING 'resolved-twin classification skipped for inbox row %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END
$alert_store$;
CREATE TRIGGER a00_operational_alert_stamp_destination BEFORE INSERT ON public.operational_alert_events FOR EACH ROW EXECUTE FUNCTION public.fn_operational_alert_stamp_destination();
CREATE TRIGGER b_operational_alert_resolved_twin_closes_firing AFTER INSERT OR UPDATE OF status, delivery_count, payload ON public.operational_alert_events
  FOR EACH ROW WHEN (new.status = 'resolved' AND jsonb_typeof(new.payload -> 'resolves_event_ids') = 'array') EXECUTE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing();
