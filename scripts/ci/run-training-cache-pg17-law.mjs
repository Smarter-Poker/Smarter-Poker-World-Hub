#!/usr/bin/env node
/**
 * Ephemeral PostgreSQL 17 Migration Law Test Harness for Training Cache.
 *
 * Boots minimal training cache + events schema in a fresh Postgres 17 database,
 * applies the real function definitions from:
 *   - supabase/migrations/20261206170000_training_cache_stamp_hydrates_event_counters.sql
 *   - supabase/migrations/20261206190500_training_cache_soft_quarantine_and_fast_drift_audit.sql
 *   - supabase/migrations/20261206203317_training_cache_drift_audit_stays_inside_its_time_budget.sql
 * and executes real SQL round-trip assertions proving:
 *   (i)   soft-quarantine preserves rows with event receipts (quality_status = 'retired')
 *         while hard-deleting zero-event invalid rows
 *   (ii)  re-insert hydrates counters from training_question_events, and re-upserting
 *         a retired row reactivates it while preserving counters
 *   (iii) snapshot-recovery answers sync active cache counters
 *   (iv)  fast drift audit catches synthetic off-shard drift within 1 run and returns
 *         healthy on the next run
 *   (v)   a bulk seed larger than the inspection cap is audited in bounded
 *         calls (never more than 2,400 rows each), every call moves the
 *         rotation on, and the whole seed is reached within a few calls
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIGRATION_HYDRATE = resolve(
  ROOT,
  'supabase/migrations/20261206170000_training_cache_stamp_hydrates_event_counters.sql',
);
const MIGRATION_SOFT_QUARANTINE = resolve(
  ROOT,
  'supabase/migrations/20261206190500_training_cache_soft_quarantine_and_fast_drift_audit.sql',
);

const MIGRATION_BOUNDED_AUDIT = resolve(
  ROOT,
  'supabase/migrations/20261206203317_training_cache_drift_audit_stays_inside_its_time_budget.sql',
);

const MIGRATION_REACTIVATE_HYDRATE = resolve(
  ROOT,
  'supabase/migrations/20261207005800_training_cache_stamp_hydrates_on_reactivation.sql',
);

const MIGRATION_DRIFT_AUDIT_INDEXES = resolve(
  ROOT,
  'supabase/migrations/20261216164000_training_cache_drift_audit_indexes.sql',
);

const MIGRATION_DRIFT_AUDIT_FAST_SWEEP = resolve(
  ROOT,
  'supabase/migrations/20261216164100_training_cache_drift_audit_fast_sweep_and_timeout.sql',
);

function psql(sql, label) {
  try {
    return execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-X', '-q'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });
  } catch (err) {
    console.error(`❌ PG17 law step failed: ${label}`);
    if (err.stdout) console.error(err.stdout);
    if (err.stderr) console.error(err.stderr);
    process.exit(1);
  }
}

function psqlFile(filePath, label) {
  try {
    return execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-X', '-q', '-f', filePath], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });
  } catch (err) {
    console.error(`❌ PG17 law migration file failed: ${label} (${filePath})`);
    if (err.stdout) console.error(err.stdout);
    if (err.stderr) console.error(err.stderr);
    process.exit(1);
  }
}

function extractFunctionsFromMigration(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const matches = raw.match(/CREATE OR REPLACE FUNCTION[\s\S]*?\$function\$;/g);
  if (!matches || matches.length < 2) {
    throw new Error(`Expected >=2 CREATE OR REPLACE FUNCTION blocks in ${filePath}`);
  }
  return matches.join('\n\n');
}

const BOOTSTRAP_SQL = `
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
END $$;

CREATE TABLE public.solved_spots_gold (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_hash text NOT NULL,
  source_artifact_checksum text NOT NULL
);

CREATE TABLE public.memory_charts_gold (
  chart_id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);

CREATE TABLE public.training_question_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id text NOT NULL UNIQUE,
  game_id text NOT NULL,
  engine_type text NOT NULL DEFAULT 'PIO',
  game_type text NOT NULL DEFAULT 'cash',
  level integer NOT NULL DEFAULT 1,
  question_data jsonb NOT NULL,
  generated_at timestamptz DEFAULT now(),
  times_used integer DEFAULT 0,
  question_kind text NOT NULL DEFAULT 'PIO',
  source_classification text NOT NULL DEFAULT 'CURATED',
  canonical_policy jsonb NOT NULL,
  scenario_hash text,
  exact_node jsonb,
  public_action_history jsonb,
  policy_version text,
  solver_version text,
  solver_binary_checksum text,
  manifest_version text,
  manifest_checksum text,
  source_checksum text,
  pipeline_commit text,
  machine_id text,
  quality_status text NOT NULL DEFAULT 'quarantined',
  source_created_at timestamptz,
  source_audited_at timestamptz,
  generator_version text NOT NULL DEFAULT 'training-cache-contract.1:curated',
  lineage jsonb NOT NULL DEFAULT '{}'::jsonb,
  content_checksum text NOT NULL,
  policy_checksum text NOT NULL,
  served_count bigint NOT NULL DEFAULT 0,
  answered_count bigint NOT NULL DEFAULT 0,
  correct_count bigint NOT NULL DEFAULT 0,
  completed_count bigint NOT NULL DEFAULT 0,
  last_served_at timestamptz,
  last_answered_at timestamptz,
  last_completed_at timestamptz,
  contract_stamped_at timestamptz NOT NULL DEFAULT now(),
  contract_audited_at timestamptz,
  audit_shard smallint,
  CONSTRAINT training_question_cache_quality_status_check CHECK (
    quality_status = ANY (ARRAY['active'::text, 'active_fallback'::text, 'quarantined'::text, 'drifted'::text])
  ),
  CONSTRAINT training_question_cache_counters_check CHECK (
    served_count >= 0 AND answered_count >= 0 AND correct_count >= 0
    AND completed_count >= 0 AND correct_count <= answered_count
  )
);

CREATE TABLE public.training_question_cache_quarantine (
  original_id uuid PRIMARY KEY,
  question_id text NOT NULL,
  game_id text NOT NULL,
  source_classification text NOT NULL,
  quarantine_reason text NOT NULL,
  original_row jsonb NOT NULL,
  quarantined_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.training_question_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  event_key text NOT NULL,
  question_id text NOT NULL,
  user_id uuid,
  is_correct boolean,
  policy_checksum text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  binding_status text NOT NULL DEFAULT 'CHECKSUM_BOUND',
  UNIQUE (event_type, event_key)
);

CREATE TABLE public.training_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  game_id text NOT NULL,
  level integer NOT NULL,
  difficulty text NOT NULL DEFAULT 'standard'
);

CREATE TABLE public.training_question_snapshots (
  snapshot_key text PRIMARY KEY,
  source_question_id text NOT NULL,
  game_id text NOT NULL,
  level integer NOT NULL,
  content_digest text,
  question_data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.training_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  game_id text NOT NULL,
  question_id text NOT NULL,
  answer_id text NOT NULL,
  is_correct boolean NOT NULL,
  level integer NOT NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  classification text,
  ev_loss numeric,
  solver_verified boolean,
  solver_source text,
  selected_frequency numeric,
  optimal_frequency numeric,
  ev_loss_measured boolean,
  evidence_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  submission_id text,
  attempt_id uuid,
  hand_ordinal smallint,
  decision_ordinal smallint,
  snapshot_key text
);

CREATE TABLE public.training_cache_audit_runs (
  run_date date PRIMARY KEY,
  status text NOT NULL,
  metrics jsonb NOT NULL,
  findings jsonb NOT NULL,
  run_count integer NOT NULL DEFAULT 1,
  started_at timestamptz NOT NULL,
  completed_at timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION public.fn_training_cache_try_timestamptz(p_value text)
RETURNS timestamptz LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_value IS NULL OR btrim(p_value) = '' THEN RETURN NULL; END IF;
  RETURN p_value::timestamptz;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_derive_classification(
  p_question_kind text, p_question jsonb, p_policy jsonb
) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(nullif(p_question ->> 'sourceClassification', ''), 'CURATED');
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_attested_classification(
  p_question_kind text, p_question jsonb, p_policy jsonb
) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT public.fn_training_cache_derive_classification(p_question_kind, p_question, p_policy);
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_row_is_valid(
  p_classification text, p_question jsonb, p_policy jsonb,
  p_scenario_hash text, p_exact_node jsonb, p_public_action_history jsonb,
  p_policy_version text, p_solver_version text, p_solver_binary_checksum text,
  p_manifest_checksum text, p_source_checksum text, p_pipeline_commit text,
  p_machine_id text
) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_typeof(p_policy) = 'object'
     AND p_policy ->> 'contractVersion' = 'smarter-poker.solver-policy.v1'
     AND jsonb_typeof(p_policy -> 'actions') = 'array'
     AND jsonb_array_length(p_policy -> 'actions') >= 1
     AND jsonb_typeof(p_policy -> 'distribution') = 'object'
     AND coalesce(p_policy -> 'distribution' ? lower(coalesce(p_question ->> 'correctAnswer', '')), false);
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_quarantine_reason(
  p_classification text, p_question jsonb, p_policy jsonb
) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT 'invalid_training_cache_row';
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_mark_contract_dirty()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.contract_stamped_at := clock_timestamp();
  NEW.audit_shard := coalesce(NEW.audit_shard, mod(get_byte(decode(md5(NEW.question_id), 'hex'), 0), 16)::smallint);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_reject_invalid_write()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.quality_status NOT IN ('active', 'active_fallback') THEN
    RAISE EXCEPTION 'training_cache_write_failed_truth_contract';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_grade(p_policy jsonb, p_answer_id text)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'valid', true,
    'isCorrect', true,
    'classification', 'optimal',
    'solverVerified', false,
    'evLossMeasured', false,
    'evLoss', 0,
    'canonicalClassification', 'optimal',
    'canonicalIsCorrect', true
  );
$$;

CREATE OR REPLACE FUNCTION public.fn_training_grade_delivered_policy_v1(
  p_policy jsonb, p_question jsonb, p_answer_id text, p_difficulty text, p_rng jsonb
) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT public.fn_training_cache_grade(p_policy, p_answer_id);
$$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_record_event(
  p_event_type text,
  p_event_key text,
  p_question_id text,
  p_user_id uuid,
  p_is_correct boolean,
  p_metadata jsonb,
  p_occurred_at timestamptz,
  p_expected_policy_checksum text
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  v_inserted boolean := false;
BEGIN
  INSERT INTO public.training_question_events (
    event_type, event_key, question_id, user_id, is_correct,
    policy_checksum, metadata, occurred_at
  ) VALUES (
    p_event_type, p_event_key, p_question_id, p_user_id, p_is_correct,
    p_expected_policy_checksum, coalesce(p_metadata, '{}'::jsonb), coalesce(p_occurred_at, now())
  )
  ON CONFLICT (event_type, event_key) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted THEN
    UPDATE public.training_question_cache c
    SET served_count = c.served_count + CASE WHEN p_event_type = 'served' THEN 1 ELSE 0 END,
        answered_count = c.answered_count + CASE WHEN p_event_type = 'answered' THEN 1 ELSE 0 END,
        correct_count = c.correct_count + CASE WHEN p_event_type = 'answered' AND coalesce(p_is_correct, false) THEN 1 ELSE 0 END,
        completed_count = c.completed_count + CASE WHEN p_event_type = 'completed' THEN 1 ELSE 0 END
    WHERE c.question_id = p_question_id;
  END IF;
  RETURN v_inserted;
END;
$$;
`;

const TRIGGERS_SQL = `
CREATE TRIGGER training_question_cache_truth_stamp
BEFORE INSERT OR UPDATE OF question_data, canonical_policy, source_classification,
  question_kind, scenario_hash, exact_node, public_action_history, policy_version,
  solver_version, solver_binary_checksum, manifest_version, manifest_checksum,
  source_checksum, pipeline_commit, machine_id, source_created_at, source_audited_at,
  generator_version, lineage, content_checksum, policy_checksum
ON public.training_question_cache
FOR EACH ROW EXECUTE FUNCTION public.fn_training_cache_stamp_row();

CREATE TRIGGER zy_training_question_cache_contract_dirty
BEFORE INSERT OR UPDATE OF question_data, canonical_policy, source_classification,
  question_kind, scenario_hash, exact_node, public_action_history, policy_version,
  solver_version, solver_binary_checksum, manifest_version, manifest_checksum,
  source_checksum, pipeline_commit, machine_id, source_created_at, source_audited_at,
  generator_version, lineage, content_checksum, policy_checksum
ON public.training_question_cache
FOR EACH ROW EXECUTE FUNCTION public.fn_training_cache_mark_contract_dirty();

CREATE TRIGGER zz_training_question_cache_truth_reject
BEFORE INSERT OR UPDATE OF question_data, canonical_policy, source_classification,
  question_kind, scenario_hash, exact_node, public_action_history, policy_version,
  solver_version, solver_binary_checksum, manifest_version, manifest_checksum,
  source_checksum, pipeline_commit, machine_id, source_created_at, source_audited_at,
  generator_version, lineage, content_checksum, policy_checksum
ON public.training_question_cache
FOR EACH ROW EXECUTE FUNCTION public.fn_training_cache_reject_invalid_write();
`;

const ASSERTIONS_SQL = `
DO $law$
DECLARE
  v_policy_v1 jsonb := jsonb_build_object(
    'contractVersion', 'smarter-poker.solver-policy.v1',
    'policyVersion', 'v1',
    'actions', jsonb_build_array('raise', 'fold'),
    'distribution', jsonb_build_object('raise', 1.0, 'fold', 0.0)
  );
  v_policy_v2 jsonb := jsonb_build_object(
    'contractVersion', 'smarter-poker.solver-policy.v1',
    'policyVersion', 'v2',
    'actions', jsonb_build_array('raise', 'call'),
    'distribution', jsonb_build_object('raise', 0.8, 'call', 0.2)
  );
  v_qdata_v1 jsonb := jsonb_build_object(
    'correctAnswer', 'raise',
    'sourceClassification', 'CURATED'
  );
  v_qdata_v2 jsonb := jsonb_build_object(
    'correctAnswer', 'raise',
    'sourceClassification', 'CURATED',
    'revision', 2
  );
  v_moved integer;
  v_row public.training_question_cache%ROWTYPE;
  v_user_id uuid := gen_random_uuid();
  v_attempt_id uuid := gen_random_uuid();
  v_answer public.training_answers%ROWTYPE;
  v_policy_v1_checksum text;
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_today_shard smallint := mod((v_today - DATE '2000-01-01')::integer, 16)::smallint;
  v_other_shard smallint := mod(v_today_shard + 7, 16)::smallint;
  v_audit_1 jsonb;
  v_audit_2 jsonb;
  v_audit_n jsonb;
  v_bulk_left integer;
  v_seed_qid text;
BEGIN
  -- ── (i) Soft-quarantine preserves rows with event receipts; hard-deletes zero-event rows ──
  INSERT INTO public.training_question_cache (
    question_id, game_id, question_data, canonical_policy
  ) VALUES
    ('q_with_events', 'game_1', v_qdata_v1, v_policy_v1),
    ('q_no_events',   'game_1', v_qdata_v1, v_policy_v1);

  INSERT INTO public.training_question_events (event_type, event_key, question_id, user_id, is_correct, occurred_at)
  VALUES
    ('served',   'ev:served:q_with_events:1',   'q_with_events', v_user_id, NULL, now() - interval '48 hours'),
    ('answered', 'ev:answered:q_with_events:1', 'q_with_events', v_user_id, true, now() - interval '48 hours');

  UPDATE public.training_question_cache
  SET served_count = 1, answered_count = 1, correct_count = 1
  WHERE question_id = 'q_with_events';

  UPDATE public.training_question_cache
  SET quality_status = 'quarantined'
  WHERE question_id IN ('q_with_events', 'q_no_events');

  v_moved := public.fn_training_cache_quarantine_invalid();
  IF v_moved <> 2 THEN
    RAISE EXCEPTION 'invariant (i) failed: expected 2 quarantined rows processed, got %', v_moved;
  END IF;

  SELECT * INTO v_row FROM public.training_question_cache WHERE question_id = 'q_with_events';
  IF NOT FOUND OR v_row.quality_status <> 'retired'
     OR v_row.served_count <> 1 OR v_row.answered_count <> 1 OR v_row.correct_count <> 1 THEN
    RAISE EXCEPTION 'invariant (i) failed: q_with_events not soft-retired with preserved counters';
  END IF;

  IF EXISTS (SELECT 1 FROM public.training_question_cache WHERE question_id = 'q_no_events') THEN
    RAISE EXCEPTION 'invariant (i) failed: zero-event q_no_events should have been hard-deleted';
  END IF;

  IF (SELECT count(*) FROM public.training_question_cache_quarantine WHERE question_id IN ('q_with_events', 'q_no_events')) <> 2 THEN
    RAISE EXCEPTION 'invariant (i) failed: quarantine archive missing snapshots';
  END IF;

  IF public.fn_training_cache_quarantine_invalid() <> 0 THEN
    RAISE EXCEPTION 'invariant (i) failed: second quarantine pass re-processed retired rows';
  END IF;

  -- Re-upserting retired row reactivates it while preserving counters
  INSERT INTO public.training_question_cache (
    question_id, game_id, question_data, canonical_policy
  ) VALUES ('q_with_events', 'game_1', v_qdata_v2, v_policy_v2)
  ON CONFLICT (question_id) DO UPDATE
  SET question_data = EXCLUDED.question_data,
      canonical_policy = EXCLUDED.canonical_policy;

  SELECT * INTO v_row FROM public.training_question_cache WHERE question_id = 'q_with_events';
  IF v_row.quality_status <> 'active' OR v_row.served_count <> 1 OR v_row.answered_count <> 1 OR v_row.correct_count <> 1 THEN
    RAISE EXCEPTION 'invariant (i/ii) failed: re-upsert of retired row lost counters or did not reactivate';
  END IF;

  -- ── (ii) Re-insert hydrates counters from immutable training_question_events ──
  INSERT INTO public.training_question_events (event_type, event_key, question_id, user_id, is_correct, occurred_at)
  VALUES
    ('served',    'ev:served:q_reinsert:1',    'q_reinsert', v_user_id, NULL, now() - interval '36 hours'),
    ('served',    'ev:served:q_reinsert:2',    'q_reinsert', v_user_id, NULL, now() - interval '35 hours'),
    ('answered',  'ev:answered:q_reinsert:1',  'q_reinsert', v_user_id, true, now() - interval '35 hours'),
    ('completed', 'ev:completed:q_reinsert:1', 'q_reinsert', v_user_id, NULL, now() - interval '35 hours');

  INSERT INTO public.training_question_cache (
    question_id, game_id, question_data, canonical_policy
  ) VALUES ('q_reinsert', 'game_1', v_qdata_v2, v_policy_v2);

  SELECT * INTO v_row FROM public.training_question_cache WHERE question_id = 'q_reinsert';
  IF v_row.served_count <> 2 OR v_row.answered_count <> 1 OR v_row.correct_count <> 1
     OR v_row.completed_count <> 1 OR v_row.times_used <> 2 THEN
    RAISE EXCEPTION 'invariant (ii) failed: re-insert did not hydrate counters (got served=%, answered=%, correct=%, completed=%)',
      v_row.served_count, v_row.answered_count, v_row.correct_count, v_row.completed_count;
  END IF;

  -- ── (iii) Snapshot-recovery answers sync active cache counters ──
  v_policy_v1_checksum := encode(extensions.digest(v_policy_v1::text, 'sha256'), 'hex');
  INSERT INTO public.training_attempts (id, user_id, game_id, level, difficulty)
  VALUES (v_attempt_id, v_user_id, 'game_1', 1, 'standard');

  INSERT INTO public.training_question_snapshots (snapshot_key, source_question_id, game_id, level, question_data)
  VALUES (
    'snap_v1_q_reinsert',
    'q_reinsert',
    'game_1',
    1,
    jsonb_build_object(
      'id', 'q_reinsert',
      'correctAnswer', 'raise',
      'sourceClassification', 'CURATED',
      'solverPolicy', v_policy_v1
    )
  );

  INSERT INTO public.training_question_events (
    event_type, event_key, question_id, user_id, policy_checksum, metadata, occurred_at
  ) VALUES (
    'served',
    'training-attempt:' || v_attempt_id::text || ':hand:1:decision:1',
    'q_reinsert',
    v_user_id,
    v_policy_v1_checksum,
    jsonb_build_object(
      'attemptId', v_attempt_id::text,
      'handOrdinal', '1',
      'decisionOrdinal', '1',
      'snapshotKey', 'snap_v1_q_reinsert',
      'difficultyMode', 'standard'
    ),
    now() - interval '30 hours'
  );
  UPDATE public.training_question_cache
  SET served_count = served_count + 1, times_used = times_used + 1
  WHERE question_id = 'q_reinsert';

  v_answer.id := gen_random_uuid();
  v_answer.user_id := v_user_id;
  v_answer.game_id := 'game_1';
  v_answer.question_id := 'q_reinsert';
  v_answer.answer_id := 'raise';
  v_answer.is_correct := true;
  v_answer.level := 1;
  v_answer.answered_at := now() - interval '29 hours';
  v_answer.classification := 'optimal';
  v_answer.ev_loss := 0;
  v_answer.solver_verified := false;
  v_answer.solver_source := NULL;
  v_answer.selected_frequency := NULL;
  v_answer.optimal_frequency := NULL;
  v_answer.ev_loss_measured := false;
  v_answer.attempt_id := v_attempt_id;
  v_answer.hand_ordinal := 1;
  v_answer.decision_ordinal := 1;
  v_answer.snapshot_key := 'snap_v1_q_reinsert';
  v_answer.evidence_metadata := jsonb_build_object(
    'policyChecksum', v_policy_v1_checksum,
    'policyVersion', 'v1',
    'dataQuality', 'CURATED',
    'difficultyMode', 'standard',
    'gradeMode', 'solver-decision',
    'canonicalSolverClassification', 'optimal',
    'canonicalSolverIsCorrect', true
  );

  PERFORM public.fn_training_record_answer_cache_event_v1(v_answer);

  SELECT * INTO v_row FROM public.training_question_cache WHERE question_id = 'q_reinsert';
  IF v_row.answered_count <> 2 OR v_row.correct_count <> 2 THEN
    RAISE EXCEPTION 'invariant (iii) failed: snapshot-recovery answer did not sync active counters (got answered=%, correct=%)',
      v_row.answered_count, v_row.correct_count;
  END IF;

  -- ── (iv) Fast drift audit catches synthetic off-shard drift in 1 run ──
  UPDATE public.training_question_cache
  SET contract_stamped_at = now() - interval '48 hours',
      contract_audited_at = now() - interval '47 hours',
      audit_shard = v_other_shard;

  -- Inject synthetic recent served event WITHOUT updating cache served_count
  INSERT INTO public.training_question_events (event_type, event_key, question_id, user_id, occurred_at)
  VALUES ('served', 'ev:synthetic-drift:1', 'q_with_events', v_user_id, now() - interval '1 hour');

  v_audit_1 := public.fn_training_cache_run_drift_audit(v_today);
  IF v_audit_1 ->> 'status' <> 'warning'
     OR (v_audit_1 #>> '{metrics,counterDriftRows}')::integer <> 1
     OR (v_audit_1 #>> '{metrics,counterRowsRepaired}')::integer <> 1
     OR (v_audit_1 #>> '{metrics,recentCounterWindowHours}')::integer <> 26 THEN
    RAISE EXCEPTION 'invariant (iv) failed: first fast drift audit did not catch off-shard drift in 1 run: %', v_audit_1;
  END IF;

  v_audit_2 := public.fn_training_cache_run_drift_audit(v_today);
  IF v_audit_2 ->> 'status' <> 'healthy'
     OR v_audit_2 -> 'findings' <> '[]'::jsonb
     OR (v_audit_2 #>> '{metrics,counterDriftRows}')::integer <> 0 THEN
    RAISE EXCEPTION 'invariant (iv) failed: second drift audit was not healthy: %', v_audit_2;
  END IF;

  -- ── (v) A bulk seed is audited in bounded calls and fully reached ──
  -- 5,000 fresh rows arrive at once (the 2026-12-02 seed was 41,940).
  SELECT question_id INTO v_seed_qid
  FROM public.training_question_cache
  WHERE quality_status = 'active'
  ORDER BY question_id
  LIMIT 1;
  IF v_seed_qid IS NULL THEN
    RAISE EXCEPTION 'invariant (v) setup failed: no active row to seed from';
  END IF;
  INSERT INTO public.training_question_cache (
    question_id, game_id, question_data, canonical_policy
  )
  SELECT 'q_bulk_' || g, c.game_id, c.question_data, c.canonical_policy
  FROM public.training_question_cache c
  CROSS JOIN generate_series(1, 5000) AS g
  WHERE c.question_id = v_seed_qid;

  FOR v_i IN 1..3 LOOP
    v_audit_n := public.fn_training_cache_run_drift_audit(v_today);
    IF (v_audit_n #>> '{metrics,rowsInspected}')::integer > 2400
       OR (v_audit_n #>> '{metrics,rowsInspected}')::integer < 1200
       OR v_audit_n ->> 'status' <> 'healthy' THEN
      RAISE EXCEPTION 'invariant (v) failed: bulk-seed audit call % was not a bounded healthy call: %', v_i, v_audit_n;
    END IF;
  END LOOP;
  SELECT count(*) INTO v_bulk_left
  FROM public.training_question_cache
  WHERE quality_status IN ('active', 'active_fallback')
    AND (contract_audited_at IS NULL OR contract_stamped_at > contract_audited_at);
  IF v_bulk_left > 5000 - 3 * 1200 THEN
    RAISE EXCEPTION 'invariant (v) failed: % seeded rows still unaudited after 3 calls', v_bulk_left;
  END IF;
  -- Clean rows rotate: the least recently audited row is always inspected,
  -- so a row outside any shard or class can never be skipped forever.
  UPDATE public.training_question_cache
  SET contract_stamped_at = now() - interval '90 days',
      contract_audited_at = now() - interval '89 days'
  WHERE question_id = v_seed_qid;
  PERFORM public.fn_training_cache_run_drift_audit(v_today);
  IF (SELECT contract_audited_at FROM public.training_question_cache
      WHERE question_id = v_seed_qid) < now() - interval '1 hour' THEN
    RAISE EXCEPTION 'invariant (v) failed: the least recently audited row was not inspected';
  END IF;

  -- ── (vi) Retired row -> snapshot-recovery answer -> ON CONFLICT DO UPDATE reactivate hydrates counters ──
  INSERT INTO public.training_question_cache (
    question_id, game_id, question_data, canonical_policy
  ) VALUES ('q_retire_reactivate', 'game_1', v_qdata_v1, v_policy_v1);

  INSERT INTO public.training_question_snapshots (snapshot_key, source_question_id, game_id, level, question_data)
  VALUES (
    'snap_v1_q_retire_reactivate',
    'q_retire_reactivate',
    'game_1',
    1,
    jsonb_build_object(
      'id', 'q_retire_reactivate',
      'correctAnswer', 'raise',
      'sourceClassification', 'CURATED',
      'solverPolicy', v_policy_v1
    )
  );

  INSERT INTO public.training_question_events (
    event_type, event_key, question_id, user_id, policy_checksum, metadata, occurred_at
  ) VALUES (
    'served',
    'training-attempt:' || v_attempt_id::text || ':hand:2:decision:1',
    'q_retire_reactivate',
    v_user_id,
    v_policy_v1_checksum,
    jsonb_build_object(
      'attemptId', v_attempt_id::text,
      'handOrdinal', '2',
      'decisionOrdinal', '1',
      'snapshotKey', 'snap_v1_q_retire_reactivate',
      'difficultyMode', 'standard'
    ),
    now() - interval '20 hours'
  );
  UPDATE public.training_question_cache
  SET served_count = 1, times_used = 1, quality_status = 'quarantined'
  WHERE question_id = 'q_retire_reactivate';

  IF public.fn_training_cache_quarantine_invalid() <> 1 THEN
    RAISE EXCEPTION 'invariant (vi) failed: q_retire_reactivate not soft-retired';
  END IF;

  SELECT * INTO v_row FROM public.training_question_cache WHERE question_id = 'q_retire_reactivate';
  IF v_row.quality_status <> 'retired' OR v_row.answered_count <> 0 THEN
    RAISE EXCEPTION 'invariant (vi) failed: expected retired row with answered_count=0, got status=% answered=%',
      v_row.quality_status, v_row.answered_count;
  END IF;

  -- Player completes in-flight hand via snapshot recovery while cache row is retired.
  v_answer.id := gen_random_uuid();
  v_answer.question_id := 'q_retire_reactivate';
  v_answer.hand_ordinal := 2;
  v_answer.decision_ordinal := 1;
  v_answer.snapshot_key := 'snap_v1_q_retire_reactivate';
  v_answer.answered_at := now() - interval '19 hours';
  PERFORM public.fn_training_record_answer_cache_event_v1(v_answer);

  -- Re-upsert reactivates the retired row; trigger must hydrate answered_count=1 from events!
  INSERT INTO public.training_question_cache (
    question_id, game_id, question_data, canonical_policy
  ) VALUES ('q_retire_reactivate', 'game_1', v_qdata_v2, v_policy_v2)
  ON CONFLICT (question_id) DO UPDATE
  SET question_data = EXCLUDED.question_data,
      canonical_policy = EXCLUDED.canonical_policy;

  SELECT * INTO v_row FROM public.training_question_cache WHERE question_id = 'q_retire_reactivate';
  IF v_row.quality_status <> 'active'
     OR v_row.served_count <> 1
     OR v_row.answered_count <> 1
     OR v_row.correct_count <> 1 THEN
    RAISE EXCEPTION 'invariant (vi) failed: reactivated retired row drifted from events (status=%, served=%, answered=%, correct=%)',
      v_row.quality_status, v_row.served_count, v_row.answered_count, v_row.correct_count;
  END IF;

  -- ── (vii) Fast-sweep indexes and 25s function-level timeout are installed ──
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = 'public.fn_training_cache_run_drift_audit(date)'::regprocedure
      AND proconfig @> ARRAY['statement_timeout=25s']
  ) THEN
    RAISE EXCEPTION 'invariant (vii) failed: fn_training_cache_run_drift_audit missing statement_timeout=25s';
  END IF;
  IF (
    SELECT count(*) FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname IN (
        'training_question_cache_dirty_pending_idx',
        'idx_solved_spots_gold_hash_checksum_cover',
        'training_question_events_question_counters_cover_idx'
      )
  ) <> 3 THEN
    RAISE EXCEPTION 'invariant (vii) failed: expected all 3 drift-audit covering/partial indexes to be installed';
  END IF;

  RAISE NOTICE 'ALL 7 PG17 TRAINING CACHE LAW INVARIANTS PASSED';
END $law$;
`;

console.log('1/5 Bootstrapping minimal PG17 training cache schema...');
psql(BOOTSTRAP_SQL, 'bootstrap');

console.log('2/5 Applying function definitions from 20261206170000 + triggers...');
psql(extractFunctionsFromMigration(MIGRATION_HYDRATE) + '\n' + TRIGGERS_SQL, '20261206170000');

console.log('3/5 Applying 20261206190500_training_cache_soft_quarantine_and_fast_drift_audit.sql...');
psqlFile(MIGRATION_SOFT_QUARANTINE, '20261206190500');

console.log('3b/5 Applying 20261206203317_training_cache_drift_audit_stays_inside_its_time_budget.sql...');
psqlFile(MIGRATION_BOUNDED_AUDIT, '20261206203317');

console.log('3c/5 Applying 20261207005800_training_cache_stamp_hydrates_on_reactivation.sql...');
psqlFile(MIGRATION_REACTIVATE_HYDRATE, '20261207005800');

console.log('3d/5 Applying 20261216164000_training_cache_drift_audit_indexes.sql...');
psqlFile(MIGRATION_DRIFT_AUDIT_INDEXES, '20261216164000');

console.log('3e/5 Applying 20261216164100_training_cache_drift_audit_fast_sweep_and_timeout.sql...');
psqlFile(MIGRATION_DRIFT_AUDIT_FAST_SWEEP, '20261216164100');

console.log('4/5 Executing PG17 round-trip law assertions...');
psql(ASSERTIONS_SQL, 'assertions');

console.log('✅ PG17 training cache migration law suite passed all 7 invariants.');
