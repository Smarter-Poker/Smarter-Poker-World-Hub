-- DRAFT. NOT APPLIED. NOT YET EXECUTED AGAINST ANY DATABASE (2026-11-29).
--
-- What it is for
--   A V31 manifest that declares `serving_context_schema` makes each worker
--   artifact carry a `serving_context` beside its certified v4 node: the
--   authored preflop line, both root ranges, the achieved solve quality and,
--   for ICM, the payouts and every stack. The gateway
--   (pages/api/internal/horse-solver-v31.js, ingestSourceArtifact) checks the
--   context against its node, calls fn_gto_v31_record_serving_context FIRST,
--   then sends the exact v4 artifact to the unchanged
--   fn_gto_v31_ingest_source_artifact. Until this migration is installed that
--   first call fails, so no serving-context dataset can write a source row.
--
-- What it deliberately does not touch
--   No existing table, function, checksum or seal. solved_spots_gold rows,
--   their node_checksum and source_artifact_checksum, and all fourteen
--   functions that pin 'smarter-poker.pio-policy.v4' are unchanged, so every
--   existing v4 row and dataset validates exactly as before.
--
-- Where it belongs
--   The gto_v31 functions are owned by the Club Arena migration chain (the
--   database is shared). Install it from there, through
--   .agent/workflows/migration-safety.md: dry-run in a rolled-back
--   transaction first, outside the hourly break window (:50-:03 UTC) and the
--   nightly schema freeze (23:45-04:15 America/Chicago). It is additive, so
--   the rollback is the DROP block at the end.

BEGIN;

-- One row per approved range file. Thousands of solves share a handful of
-- ranges, so the 1,326 weights are stored once and referenced.
CREATE TABLE IF NOT EXISTS public.gto_v31_root_ranges (
  range_bundle_checksum text NOT NULL CHECK (range_bundle_checksum ~ '^[0-9a-f]{64}$'),
  path                  text NOT NULL CHECK (path ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{1,255}$'),
  file_checksum         text NOT NULL CHECK (file_checksum ~ '^[0-9a-f]{64}$'),
  combo_order           text NOT NULL CHECK (combo_order = 'card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325'),
  weights               jsonb NOT NULL CHECK (jsonb_typeof(weights) = 'array' AND jsonb_array_length(weights) = 1326),
  -- PostgreSQL owns this checksum, as it owns node_checksum: sha256 of the
  -- stored jsonb text, so it never depends on Python or JavaScript number rendering.
  weights_checksum      text NOT NULL,
  recorded_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (range_bundle_checksum, path)
);

CREATE TABLE IF NOT EXISTS public.gto_v31_serving_contexts (
  source_row_id     uuid PRIMARY KEY,           -- = solved_spots_gold.id (deterministic artifact id)
  dataset_id        uuid NOT NULL REFERENCES public.gto_v31_datasets(dataset_id),
  machine_id        text NOT NULL CHECK (machine_id IN ('M1', 'M2')),
  manifest_checksum text NOT NULL CHECK (manifest_checksum ~ '^[0-9a-f]{64}$'),
  scenario_id       text NOT NULL,
  target_id         text NOT NULL,
  origin            text NOT NULL CHECK (origin IN ('worker', 'backfill')),
  preflop           jsonb,                      -- null only for a backfilled row with no reviewed line
  range_bundle_checksum text NOT NULL,
  oop_range_path    text NOT NULL,
  ip_range_path     text NOT NULL,
  solve_quality     jsonb NOT NULL,
  icm               jsonb,                      -- null for cash and chip EV
  context_checksum  text NOT NULL,              -- sha256 of the stored context without the weights
  recorded_at       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (range_bundle_checksum, oop_range_path)
    REFERENCES public.gto_v31_root_ranges(range_bundle_checksum, path),
  FOREIGN KEY (range_bundle_checksum, ip_range_path)
    REFERENCES public.gto_v31_root_ranges(range_bundle_checksum, path),
  -- A worker row always has a measured exploitability and an authored line.
  CHECK (origin = 'backfill' OR (preflop IS NOT NULL AND solve_quality ? 'exploitability'
         AND jsonb_typeof(solve_quality->'exploitability') = 'number'))
);
CREATE INDEX IF NOT EXISTS gto_v31_serving_contexts_dataset_idx
  ON public.gto_v31_serving_contexts(dataset_id);

ALTER TABLE public.gto_v31_root_ranges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gto_v31_serving_contexts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gto_v31_root_ranges, public.gto_v31_serving_contexts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_gto_v31_store_serving_context(
  p_dataset_id uuid, p_machine_id text, p_source_row_id uuid, p_serving_context jsonb, p_origin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_dataset public.gto_v31_datasets%ROWTYPE;
  v_ranges jsonb := p_serving_context->'root_ranges';
  v_side text;
  v_range jsonb;
  v_weights_checksum text;
  v_existing public.gto_v31_root_ranges%ROWTYPE;
  v_stored jsonb;
  v_checksum text;
  v_prior text;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'service_role required';
  END IF;
  SELECT * INTO v_dataset FROM public.gto_v31_datasets WHERE dataset_id = p_dataset_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'dataset is unknown' USING ERRCODE = '55000'; END IF;
  IF p_origin = 'worker' AND v_dataset.state <> 'building' THEN
    RAISE EXCEPTION 'dataset is not building' USING ERRCODE = '55000';
  END IF;
  IF p_origin NOT IN ('worker', 'backfill')
     OR p_machine_id NOT IN ('M1', 'M2') OR NOT (p_machine_id = ANY (v_dataset.machine_ids))
     OR p_source_row_id IS NULL
     OR jsonb_typeof(p_serving_context) IS DISTINCT FROM 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(p_serving_context)) <> 8
     OR NOT (p_serving_context ?& ARRAY['schema', 'manifest_checksum', 'scenario_id', 'target_id',
                                         'preflop', 'root_ranges', 'solve_quality', 'icm'])
     OR p_serving_context->>'schema' IS DISTINCT FROM 'smarter-poker.pio-serving-context.v1'
     OR p_serving_context->>'manifest_checksum' IS DISTINCT FROM v_dataset.manifest_checksum
     OR v_dataset.policy_export_schema IS DISTINCT FROM 'smarter-poker.pio-policy.v4'
     OR jsonb_typeof(p_serving_context->'scenario_id') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_serving_context->'target_id') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_serving_context->'solve_quality') IS DISTINCT FROM 'object'
     OR jsonb_typeof(v_ranges) IS DISTINCT FROM 'object'
     OR v_ranges->>'schema' IS DISTINCT FROM 'smarter-poker.pio-root-ranges.v1'
     OR v_ranges->>'range_bundle_checksum' IS DISTINCT FROM v_dataset.range_bundle_checksum
     OR ((p_serving_context->'solve_quality'->>'unit') = 'chips') <> (jsonb_typeof(p_serving_context->'icm') = 'null')
  THEN
    RAISE EXCEPTION 'serving context disagrees with the immutable dataset contract' USING ERRCODE = '55000';
  END IF;

  FOREACH v_side IN ARRAY ARRAY['OOP', 'IP'] LOOP
    v_range := v_ranges->v_side;
    IF jsonb_typeof(v_range) IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_range->'weights') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_range->'weights') <> 1326
       OR COALESCE(v_range->>'file_checksum', '') !~ '^[0-9a-f]{64}$'
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_range->'weights') w(value)
                   WHERE jsonb_typeof(w.value) <> 'number'
                      OR (w.value #>> '{}')::numeric < 0 OR (w.value #>> '{}')::numeric > 1)
       OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_range->'weights') w(value)
                       WHERE (w.value #>> '{}')::numeric > 0) THEN
      RAISE EXCEPTION 'serving context % root range is invalid', v_side USING ERRCODE = '55000';
    END IF;
    v_weights_checksum := encode(sha256(convert_to((v_range->'weights')::text, 'UTF8')), 'hex');
    SELECT * INTO v_existing FROM public.gto_v31_root_ranges
     WHERE range_bundle_checksum = v_dataset.range_bundle_checksum AND path = v_range->>'path';
    IF FOUND THEN
      -- One approved file has one vector, for ever.
      IF v_existing.file_checksum <> v_range->>'file_checksum' OR v_existing.weights_checksum <> v_weights_checksum THEN
        RAISE EXCEPTION 'root range % differs from the vector already recorded for this file', v_range->>'path'
          USING ERRCODE = '55000';
      END IF;
    ELSE
      INSERT INTO public.gto_v31_root_ranges(range_bundle_checksum, path, file_checksum, combo_order, weights, weights_checksum)
      VALUES (v_dataset.range_bundle_checksum, v_range->>'path', v_range->>'file_checksum',
              v_ranges->>'combo_order', v_range->'weights', v_weights_checksum);
    END IF;
  END LOOP;

  -- The stored context names its ranges; the weights live once, above.
  v_stored := p_serving_context #- '{root_ranges,OOP,weights}' #- '{root_ranges,IP,weights}';
  v_checksum := encode(sha256(convert_to(v_stored::text, 'UTF8')), 'hex');
  SELECT context_checksum INTO v_prior FROM public.gto_v31_serving_contexts WHERE source_row_id = p_source_row_id;
  IF FOUND THEN
    IF v_prior <> v_checksum THEN
      RAISE EXCEPTION 'a different serving context is already recorded for this source row' USING ERRCODE = '55000';
    END IF;
    RETURN jsonb_build_object('source_row_id', p_source_row_id, 'context_checksum', v_checksum, 'idempotent', true);
  END IF;
  INSERT INTO public.gto_v31_serving_contexts(source_row_id, dataset_id, machine_id, manifest_checksum,
    scenario_id, target_id, origin, preflop, range_bundle_checksum, oop_range_path, ip_range_path,
    solve_quality, icm, context_checksum)
  VALUES (p_source_row_id, p_dataset_id, p_machine_id, v_dataset.manifest_checksum,
    p_serving_context->>'scenario_id', p_serving_context->>'target_id', p_origin,
    NULLIF(p_serving_context->'preflop', 'null'::jsonb), v_dataset.range_bundle_checksum,
    v_ranges#>>'{OOP,path}', v_ranges#>>'{IP,path}', p_serving_context->'solve_quality',
    NULLIF(p_serving_context->'icm', 'null'::jsonb), v_checksum);
  RETURN jsonb_build_object('source_row_id', p_source_row_id, 'context_checksum', v_checksum, 'idempotent', false);
END;
$function$;

-- The gateway's call: a live worker, a building dataset.
CREATE OR REPLACE FUNCTION public.fn_gto_v31_record_serving_context(
  p_dataset_id uuid, p_machine_id text, p_source_row_id uuid, p_serving_context jsonb)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.fn_gto_v31_store_serving_context(p_dataset_id, p_machine_id, p_source_row_id, p_serving_context, 'worker');
$function$;

REVOKE ALL ON FUNCTION public.fn_gto_v31_store_serving_context(uuid, text, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_gto_v31_record_serving_context(uuid, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_gto_v31_record_serving_context(uuid, text, uuid, jsonb) TO service_role;
-- fn_gto_v31_store_serving_context with origin 'backfill' is run by an operator
-- as postgres from backfill_serving_context.py output; it is not granted to service_role.

-- A solve is servable when its source row AND its context both exist.
CREATE OR REPLACE VIEW public.gto_v31_servable_solves
WITH (security_invoker = true) AS
SELECT g.id AS source_row_id, c.dataset_id, g.game_type, g.stack_depth, g.street, g.machine_id,
       c.origin, c.scenario_id, c.target_id, c.preflop, c.solve_quality, c.icm,
       c.range_bundle_checksum, c.oop_range_path, c.ip_range_path, c.context_checksum
  FROM public.solved_spots_gold g
  JOIN public.gto_v31_serving_contexts c ON c.source_row_id = g.id;

-- How much of a dataset can be served: run before and after every capture.
CREATE OR REPLACE FUNCTION public.fn_gto_v31_serving_context_coverage(p_dataset_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'source_rows', count(*),
    'with_context', count(c.source_row_id),
    'with_preflop_line', count(*) FILTER (WHERE c.preflop IS NOT NULL),
    'with_measured_exploitability', count(*) FILTER (WHERE jsonb_typeof(c.solve_quality->'exploitability') = 'number'),
    'missing_context', count(*) - count(c.source_row_id))
    FROM public.gto_v31_source_artifacts a
    LEFT JOIN public.gto_v31_serving_contexts c ON c.source_row_id = a.source_row_id
   WHERE a.dataset_id = p_dataset_id;
$function$;

-- Post-apply assertion: the new objects exist and no existing object changed.
DO $assert$
BEGIN
  IF to_regclass('public.gto_v31_serving_contexts') IS NULL OR to_regclass('public.gto_v31_root_ranges') IS NULL
     OR to_regprocedure('public.fn_gto_v31_record_serving_context(uuid,text,uuid,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'serving context objects were not created';
  END IF;
  IF (SELECT count(*) FROM public.gto_v31_serving_contexts) <> 0 THEN
    RAISE EXCEPTION 'serving contexts must start empty';
  END IF;
END;
$assert$;

COMMIT;

-- Rollback (additive migration; run only while gto_v31_serving_contexts is empty or disposable):
--   DROP VIEW IF EXISTS public.gto_v31_servable_solves;
--   DROP FUNCTION IF EXISTS public.fn_gto_v31_serving_context_coverage(uuid);
--   DROP FUNCTION IF EXISTS public.fn_gto_v31_record_serving_context(uuid, text, uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.fn_gto_v31_store_serving_context(uuid, text, uuid, jsonb, text);
--   DROP TABLE IF EXISTS public.gto_v31_serving_contexts;
--   DROP TABLE IF EXISTS public.gto_v31_root_ranges;
