-- ═══════════════════════════════════════════════════════════════════════
-- 20261128210000_trivia_phase7_final_bank_perfection.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data only: no DDL, no function, no policy change)
-- AUTHOR:      Antigravity agent (db-truth-cleaner Phase 7 final bank audit, 2026-11-28)
-- AFFECTS:     public.trivia_questions (quality_score, daily_date, engine_metadata,
--              question, explanation, options, updated_at)
-- IRREVERSIBLE: no (every demoted row records demoted_reason, demoted_at, and
--               demoted_prior_quality_score in engine_metadata; rewritten and
--               normalized rows retain prior text in public.trivia_question_revisions
--               via trg_trivia_capture_question_revision_v1)
--
-- WHY:
--   Full deterministic Phase 7 forensic audit across all 7,933 active serving
--   questions in public.trivia_eligible_questions_serving_v1 using the upgraded
--   src/lib/trivia/pokerHandTruthEvaluator.mjs (BLOCKER_NOT_ON_BOARD,
--   ARBITRARY_MIXED_FREQ_OPTIONS, SEVERE_ANSWER_LENGTH_GIVEAWAY) plus deep
--   strategy-bank inspection identified 121 defective active rows:
--   - phase7_arbitrary_mixed_freq_options: 17 rows
--   - phase7_blocker_not_on_board: 3 rows
--   - phase7_false_two_overcards: 1 row
--   - phase7_flop_asks_river_without_cards: 6 rows
--   - phase7_impossible_hand_or_action_logic: 8 rows
--   - phase7_impossible_oop_ip_or_seat_order: 15 rows
--   - phase7_inverted_mdf_or_ratio_math: 17 rows
--   - phase7_oesd_fold_or_draw_math_hallucination: 7 rows
--   - phase7_severe_answer_length_giveaway: 47 rows
--   Additionally, surviving active strategy rows still used third-person
--   "Hero" phrasing (instead of natural second-person "You"), and 8 active
--   rows retained hyphenated "big-blind", "small-blind", or "under-the-gun"
--   inside options JSONB strings.
--
-- HOW:
--   1. Pre-flight: verify public.trivia_questions columns and the serving view
--      public.trivia_eligible_questions_serving_v1 exist with expected types.
--   2. Demote all 121 explicitly audited UUIDs (grouped by exact
--      demoted_reason) where quality_score >= 6 by setting quality_score = 4,
--      daily_date = NULL, updated_at = now(), and tagging engine_metadata with
--      demoted_reason, demoted_at, and demoted_prior_quality_score.
--      Idempotent: re-running touches 0 rows because demoted rows no longer
--      satisfy quality_score >= 6.
--   3. Rewrite all surviving active (quality_score >= 6) strategy rows from
--      third-person "Hero" to natural second-person "You" across question,
--      explanation, and options while preserving sentence casing and zero
--      question_fingerprint collisions.
--      Idempotent: rewritten strategy rows no longer match any Hero token.
--   4. Normalize remaining hyphenated "big-blind", "small-blind", and
--      "under-the-gun" strings to "Big Blind", "Small Blind", and
--      "Under The Gun" across question, explanation, and options on all
--      surviving active (quality_score >= 6) rows.
--      Idempotent: normalized rows no longer match any hyphenated blind token.
--   5. Post-apply: assert 0 of the 121 audited UUIDs remain active,
--      0 surviving active strategy rows retain third-person Hero phrasing,
--      0 surviving active rows retain hyphenated blind/UTG strings, and all
--      10 serving categories in public.trivia_eligible_questions_serving_v1
--      retain >= 100 rows each (min category gto_scenarios = 141).
--
-- PROOF: verified live on PokerIQ-Production via supabase db query --linked
--   (dry-run ROLLBACK + live apply + second-run 0-row idempotency proof) on
--   2026-11-28. All 10 serving categories remain healthy (7,812 clean active
--   rows total; min category gto_scenarios = 141).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(req.col || ' (' || req.dtype || ')', ', ' ORDER BY req.col)
    INTO v_missing
  FROM (
    VALUES
      ('category', 'text'),
      ('daily_date', 'date'),
      ('engine_metadata', 'jsonb'),
      ('explanation', 'text'),
      ('id', 'uuid'),
      ('options', 'jsonb'),
      ('quality_score', 'integer'),
      ('question', 'text'),
      ('updated_at', 'timestamp with time zone')
  ) AS req(col, dtype)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'trivia_questions'
      AND c.column_name = req.col
      AND c.data_type = req.dtype
  );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.trivia_questions missing expected column(s): %', v_missing;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.views
    WHERE table_schema = 'public'
      AND table_name = 'trivia_eligible_questions_serving_v1'
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: view public.trivia_eligible_questions_serving_v1 not found';
  END IF;
END $$;

DO $$
DECLARE
  v_demoted bigint := 0;
  v_hero_rewritten bigint := 0;
  v_blinds_normalized bigint := 0;
  v_rem_audited bigint := 0;
  v_rem_hero bigint := 0;
  v_rem_hyphen bigint := 0;
  v_cat_count integer := 0;
  v_min_cat_count bigint := 0;
  v_min_cat_name text := NULL;
  v_rec record;
  v_q text;
  v_exp text;
  v_opts jsonb;
  v_opt_arr text[];
  v_opt_val text;
  v_i integer;
  v_audited_ids uuid[] := ARRAY[
    '00442d26-9ad1-44aa-bb68-89ec2fd2990b'::uuid,
    '036171b5-79fc-4d70-a191-d7e514bf979e'::uuid,
    '04336a8b-dc0b-42f1-abf9-20cad1582a11'::uuid,
    '06a8973b-eed0-46e3-a53f-aba3f7be5e53'::uuid,
    '06ab0197-20fd-426d-8251-d148463b7c13'::uuid,
    '07cba71a-0c88-4379-860d-88efc3d11169'::uuid,
    '081cd711-6aeb-4dfe-b28b-89296449704a'::uuid,
    '0939c18b-f717-4372-907c-610bb315850a'::uuid,
    '0a52622c-f46d-47ae-96e0-c637ac81a6d8'::uuid,
    '0aee7fbb-39cf-4df4-b771-a75c9ea96dc2'::uuid,
    '0b47e613-3c03-4e5d-aed4-5e31b7ccb2fe'::uuid,
    '0d2adfd7-9f20-43f4-83ee-8811f9f63534'::uuid,
    '0db1aade-741d-4bd9-9034-0f0432a6f82a'::uuid,
    '107ca70a-5e2b-4d0e-b20f-b7221a22a6f3'::uuid,
    '11bcac11-de2d-463b-9d07-aed5e4539e67'::uuid,
    '14608051-0bda-4efb-ba42-5fbb7262910b'::uuid,
    '1634add1-8df1-46b6-b17a-17e20d7ee6e2'::uuid,
    '163e9254-31bf-46e6-bc39-8e8ae9a531fb'::uuid,
    '1c4e5fe9-e9af-436d-bc03-a004bf3aba69'::uuid,
    '2170b3a3-2036-48fa-ad3e-be19971ac0f1'::uuid,
    '2203b735-11cd-47d9-ad5a-e398d6f9bf15'::uuid,
    '24d6edd8-4b9a-44ac-a861-5dacd8af8511'::uuid,
    '2b7048ee-eb2b-41e4-ac40-1aaf46c712c4'::uuid,
    '316c36f3-295f-497b-baf1-6b590ba32d62'::uuid,
    '316d3ac3-eb55-4322-a3c3-2c1ade754de0'::uuid,
    '32e1fafc-59cf-4149-bbdf-3fd6194ec86a'::uuid,
    '364dda67-8292-411b-89aa-60b1edaaed53'::uuid,
    '3a4c15be-3a35-419b-bda6-ace97d228402'::uuid,
    '3a55a384-bc6b-4941-8e5c-fe56c6bf1200'::uuid,
    '3a9ed6c7-afcc-428e-ba25-8fe11b5de168'::uuid,
    '3af1a2e7-347c-4fd3-b3e1-2c941c47b25a'::uuid,
    '3b515330-8fdc-465a-978e-9a260e0ea1a9'::uuid,
    '3b5cd2ae-4a27-4e52-b0eb-4b119337bf28'::uuid,
    '3dd7db55-5174-43fe-a1c5-eccebdcf7df9'::uuid,
    '3ea99b85-f638-48ac-b521-00b51e22950b'::uuid,
    '3f72bf55-3ea2-48d8-ab47-2bc6df1b24c4'::uuid,
    '400d5505-ab5b-432d-b90f-f238bf8cf98a'::uuid,
    '45a352e0-4169-4a7f-a74d-41a3196c421e'::uuid,
    '463598cb-1e9d-49ab-8693-727c9742330e'::uuid,
    '47332872-b1eb-4a64-a2b6-58df13f4f8d4'::uuid,
    '474ec536-69bb-4f0a-ad7a-39d2950ba2b6'::uuid,
    '4a2e0590-d53d-44cf-a682-ac3e81be2599'::uuid,
    '4b324727-5a9e-4d9f-8346-1929b62b5536'::uuid,
    '4baa916e-50b0-4c3b-a0f8-2fe27b2a411d'::uuid,
    '4d1da529-378a-4e8d-88e9-66c3f15adbda'::uuid,
    '50e25d15-4266-49ba-97b9-bc4c3a6a3128'::uuid,
    '51660f3d-473c-4169-a953-fc9fad436417'::uuid,
    '521498ac-d7aa-4ede-979c-969f2ec12125'::uuid,
    '5216bd8c-98b1-4f79-8529-ce5f5b2eb1a4'::uuid,
    '55aeee02-a5bf-44e6-b678-d29546db061e'::uuid,
    '5808bc28-59a5-4ff1-a0bc-92790285035d'::uuid,
    '58b8465c-a2d5-463c-b636-f0ac2732912d'::uuid,
    '5a6563d8-c305-4f41-a0fc-eb5161c2bc96'::uuid,
    '5b441457-1463-49de-a435-bfd03542f211'::uuid,
    '608929cf-0423-4aad-a834-72daa5e86589'::uuid,
    '643dadd8-0323-43ba-9b71-e1f8aad6beb4'::uuid,
    '651eca25-db36-4fc4-8acb-50d2c3c26f60'::uuid,
    '6abf2ba5-f3af-435f-92a4-67720ddfe5d7'::uuid,
    '6fa25eac-6b2b-4db4-b9f9-eb20e9dc631a'::uuid,
    '70624b33-2293-46b7-b33b-426bbd37a5d0'::uuid,
    '7406d5e7-20b9-4f0a-a0b8-ee99f474a507'::uuid,
    '75b2d10a-df6d-497c-b5cc-d1b55c6a4ab9'::uuid,
    '75fc4afa-e383-446d-9410-b69ebb09a573'::uuid,
    '781db119-48a2-4574-b081-9d9fae7810bf'::uuid,
    '7bad8a20-7f85-436d-9840-9c6b3c0118dc'::uuid,
    '806923a6-81d9-4547-8638-10be6c6ae44a'::uuid,
    '81728a4e-8b0b-4b27-8ae6-3736175383b8'::uuid,
    '83c7601a-6f8e-412e-8719-77d8e524beda'::uuid,
    '842a8766-83d2-49a2-88eb-ded28d309a03'::uuid,
    '864ca8eb-fffa-4b1d-924a-40b4a60ba630'::uuid,
    '8666fbd0-2de6-497b-b0ab-0ad295fae04d'::uuid,
    '8b911ea0-6219-4ea1-a57b-3e064b835f36'::uuid,
    '90cf4a66-e933-4003-8bdb-ba055f28264d'::uuid,
    '9135bd65-7650-417d-9790-4e94a82a821b'::uuid,
    '93cb0a23-94c7-4700-b437-a1ff187ba0d2'::uuid,
    '93f0be45-f7bc-495c-8245-c9bb3cea978e'::uuid,
    '93fee3a0-e188-4d88-8870-b35098424f89'::uuid,
    '959545a9-042c-431e-88b8-2fd72c75604e'::uuid,
    '96dbbb66-a962-4c8e-9768-cb4ec11ce229'::uuid,
    '96dc4b3c-de68-4d1d-a10b-cb4548684ca2'::uuid,
    '9ff1966a-97a7-43c4-bd36-cd09b063827b'::uuid,
    'a1ff3251-6019-463c-9509-dd59d39cfb41'::uuid,
    'a62782e8-e5d2-409b-ac00-3be6a5249e5c'::uuid,
    'a74ae424-8df5-4dfe-9e4b-992e83a2ce9c'::uuid,
    'ad783b94-0cf0-4f58-9694-fe2c51bb4826'::uuid,
    'af1b3266-8837-406f-a3d0-9f4f50399514'::uuid,
    'b1007630-9edc-4f73-8513-37eb9edc94e1'::uuid,
    'b2a777f9-acfe-463a-afd5-f5e38f9418de'::uuid,
    'b5493ff6-5eaf-425b-ba8d-05f7f9b528b9'::uuid,
    'b56a10e7-3ab9-4de8-8090-27467cbbfc05'::uuid,
    'b65f42b7-43f8-4f4b-888c-69ec475ca397'::uuid,
    'b7b413a7-9c61-428a-a21d-7e4816fbe512'::uuid,
    'b8070244-c506-47f8-8ce1-99438308e3e9'::uuid,
    'b92bb28b-fceb-4a0f-9214-d7dbcde29ad8'::uuid,
    'b9f72297-fec7-464f-b015-56c8ff6527be'::uuid,
    'ba87ced6-d5cf-4fda-bc19-83fbc8af0920'::uuid,
    'bc409fb8-cf7f-465a-8a2d-21e192b8132a'::uuid,
    'bfa5f3c7-f404-40f8-b418-215f50641620'::uuid,
    'c0af826a-4c19-401a-9add-b8e7ea49877e'::uuid,
    'c36fac6e-f0ab-4783-ada1-1d5b2549e425'::uuid,
    'c6d3f15b-a65a-4e12-94d4-e5b0a5facfed'::uuid,
    'c973dac4-c810-4754-92b4-b44d59057260'::uuid,
    'cd0cdec7-b065-4ac3-8595-d6fe887d2ef1'::uuid,
    'cf6ce0b4-931f-4368-92cb-7b5b75d73cb7'::uuid,
    'd1979231-4d97-4444-9242-35146154824f'::uuid,
    'd4039107-076a-4d73-9530-317446d1c16a'::uuid,
    'd6804420-88ea-4644-83dc-7ed0a2cb4b8e'::uuid,
    'd93eab68-cf7d-4a9d-9942-24dc6d097b7e'::uuid,
    'da587afd-1b0c-4425-bfaa-833ace2b2619'::uuid,
    'db385c27-b37c-43f0-b39a-a545a7c070fb'::uuid,
    'e28837f8-938e-4640-9f5d-f32afc4c154a'::uuid,
    'e4b18547-3ef2-48de-8ff7-1ce2d36e12c9'::uuid,
    'e595dddd-c1c6-4a39-9e78-16aa6ddb801c'::uuid,
    'e5cb5c83-1b77-475d-b8cd-f5dd0a315153'::uuid,
    'ea4b58d9-838a-42b9-84f9-cdafba9bc1bc'::uuid,
    'f0742b63-9531-43c2-8cf5-f0859563191c'::uuid,
    'f4d4c91b-9fa4-4c48-96e8-04f40d09c736'::uuid,
    'f80fa1d5-442f-471d-813f-edd595aeb6fa'::uuid,
    'f9216c0d-58dc-4b0d-9b6d-4573a5b22e49'::uuid,
    'fe3af98a-b935-4885-8c8e-cceb5986bec7'::uuid,
    'fe60c89c-45ca-4a00-a20d-fa773869fb2c'::uuid
  ];
BEGIN
  -- 1. Demote all 121 explicitly audited defective active rows (idempotent).
  WITH audit_targets AS (
    SELECT unnest(ARRAY[
      '0db1aade-741d-4bd9-9034-0f0432a6f82a'::uuid,
      '32e1fafc-59cf-4149-bbdf-3fd6194ec86a'::uuid,
      '3ea99b85-f638-48ac-b521-00b51e22950b'::uuid,
      '3f72bf55-3ea2-48d8-ab47-2bc6df1b24c4'::uuid,
      '5216bd8c-98b1-4f79-8529-ce5f5b2eb1a4'::uuid,
      '58b8465c-a2d5-463c-b636-f0ac2732912d'::uuid,
      '608929cf-0423-4aad-a834-72daa5e86589'::uuid,
      '651eca25-db36-4fc4-8acb-50d2c3c26f60'::uuid,
      '75fc4afa-e383-446d-9410-b69ebb09a573'::uuid,
      '842a8766-83d2-49a2-88eb-ded28d309a03'::uuid,
      '90cf4a66-e933-4003-8bdb-ba055f28264d'::uuid,
      '96dc4b3c-de68-4d1d-a10b-cb4548684ca2'::uuid,
      'af1b3266-8837-406f-a3d0-9f4f50399514'::uuid,
      'bc409fb8-cf7f-465a-8a2d-21e192b8132a'::uuid,
      'bfa5f3c7-f404-40f8-b418-215f50641620'::uuid,
      'c36fac6e-f0ab-4783-ada1-1d5b2549e425'::uuid,
      'db385c27-b37c-43f0-b39a-a545a7c070fb'::uuid
    ]) AS id, 'phase7_arbitrary_mixed_freq_options'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '4a2e0590-d53d-44cf-a682-ac3e81be2599'::uuid,
      '7406d5e7-20b9-4f0a-a0b8-ee99f474a507'::uuid,
      'd1979231-4d97-4444-9242-35146154824f'::uuid
    ]) AS id, 'phase7_blocker_not_on_board'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      'c6d3f15b-a65a-4e12-94d4-e5b0a5facfed'::uuid
    ]) AS id, 'phase7_false_two_overcards'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '163e9254-31bf-46e6-bc39-8e8ae9a531fb'::uuid,
      '2170b3a3-2036-48fa-ad3e-be19971ac0f1'::uuid,
      '3a4c15be-3a35-419b-bda6-ace97d228402'::uuid,
      '4b324727-5a9e-4d9f-8346-1929b62b5536'::uuid,
      'e28837f8-938e-4640-9f5d-f32afc4c154a'::uuid,
      'f80fa1d5-442f-471d-813f-edd595aeb6fa'::uuid
    ]) AS id, 'phase7_flop_asks_river_without_cards'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '0d2adfd7-9f20-43f4-83ee-8811f9f63534'::uuid,
      '643dadd8-0323-43ba-9b71-e1f8aad6beb4'::uuid,
      '93cb0a23-94c7-4700-b437-a1ff187ba0d2'::uuid,
      '93fee3a0-e188-4d88-8870-b35098424f89'::uuid,
      'b8070244-c506-47f8-8ce1-99438308e3e9'::uuid,
      'b92bb28b-fceb-4a0f-9214-d7dbcde29ad8'::uuid,
      'cd0cdec7-b065-4ac3-8595-d6fe887d2ef1'::uuid,
      'da587afd-1b0c-4425-bfaa-833ace2b2619'::uuid
    ]) AS id, 'phase7_impossible_hand_or_action_logic'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '00442d26-9ad1-44aa-bb68-89ec2fd2990b'::uuid,
      '1634add1-8df1-46b6-b17a-17e20d7ee6e2'::uuid,
      '3a9ed6c7-afcc-428e-ba25-8fe11b5de168'::uuid,
      '3af1a2e7-347c-4fd3-b3e1-2c941c47b25a'::uuid,
      '45a352e0-4169-4a7f-a74d-41a3196c421e'::uuid,
      '5808bc28-59a5-4ff1-a0bc-92790285035d'::uuid,
      '6fa25eac-6b2b-4db4-b9f9-eb20e9dc631a'::uuid,
      '70624b33-2293-46b7-b33b-426bbd37a5d0'::uuid,
      '8b911ea0-6219-4ea1-a57b-3e064b835f36'::uuid,
      '9ff1966a-97a7-43c4-bd36-cd09b063827b'::uuid,
      'a1ff3251-6019-463c-9509-dd59d39cfb41'::uuid,
      'b65f42b7-43f8-4f4b-888c-69ec475ca397'::uuid,
      'b7b413a7-9c61-428a-a21d-7e4816fbe512'::uuid,
      'c973dac4-c810-4754-92b4-b44d59057260'::uuid,
      'd93eab68-cf7d-4a9d-9942-24dc6d097b7e'::uuid
    ]) AS id, 'phase7_impossible_oop_ip_or_seat_order'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '24d6edd8-4b9a-44ac-a861-5dacd8af8511'::uuid,
      '364dda67-8292-411b-89aa-60b1edaaed53'::uuid,
      '3dd7db55-5174-43fe-a1c5-eccebdcf7df9'::uuid,
      '400d5505-ab5b-432d-b90f-f238bf8cf98a'::uuid,
      '521498ac-d7aa-4ede-979c-969f2ec12125'::uuid,
      '7bad8a20-7f85-436d-9840-9c6b3c0118dc'::uuid,
      '81728a4e-8b0b-4b27-8ae6-3736175383b8'::uuid,
      '83c7601a-6f8e-412e-8719-77d8e524beda'::uuid,
      '864ca8eb-fffa-4b1d-924a-40b4a60ba630'::uuid,
      '959545a9-042c-431e-88b8-2fd72c75604e'::uuid,
      '96dbbb66-a962-4c8e-9768-cb4ec11ce229'::uuid,
      'a74ae424-8df5-4dfe-9e4b-992e83a2ce9c'::uuid,
      'cf6ce0b4-931f-4368-92cb-7b5b75d73cb7'::uuid,
      'd6804420-88ea-4644-83dc-7ed0a2cb4b8e'::uuid,
      'e5cb5c83-1b77-475d-b8cd-f5dd0a315153'::uuid,
      'ea4b58d9-838a-42b9-84f9-cdafba9bc1bc'::uuid,
      'fe3af98a-b935-4885-8c8e-cceb5986bec7'::uuid
    ]) AS id, 'phase7_inverted_mdf_or_ratio_math'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '07cba71a-0c88-4379-860d-88efc3d11169'::uuid,
      '107ca70a-5e2b-4d0e-b20f-b7221a22a6f3'::uuid,
      '14608051-0bda-4efb-ba42-5fbb7262910b'::uuid,
      '93f0be45-f7bc-495c-8245-c9bb3cea978e'::uuid,
      'ba87ced6-d5cf-4fda-bc19-83fbc8af0920'::uuid,
      'e4b18547-3ef2-48de-8ff7-1ce2d36e12c9'::uuid,
      'f9216c0d-58dc-4b0d-9b6d-4573a5b22e49'::uuid
    ]) AS id, 'phase7_oesd_fold_or_draw_math_hallucination'::text AS demoted_reason
    UNION ALL
    SELECT unnest(ARRAY[
      '036171b5-79fc-4d70-a191-d7e514bf979e'::uuid,
      '04336a8b-dc0b-42f1-abf9-20cad1582a11'::uuid,
      '06a8973b-eed0-46e3-a53f-aba3f7be5e53'::uuid,
      '06ab0197-20fd-426d-8251-d148463b7c13'::uuid,
      '081cd711-6aeb-4dfe-b28b-89296449704a'::uuid,
      '0939c18b-f717-4372-907c-610bb315850a'::uuid,
      '0a52622c-f46d-47ae-96e0-c637ac81a6d8'::uuid,
      '0aee7fbb-39cf-4df4-b771-a75c9ea96dc2'::uuid,
      '0b47e613-3c03-4e5d-aed4-5e31b7ccb2fe'::uuid,
      '11bcac11-de2d-463b-9d07-aed5e4539e67'::uuid,
      '1c4e5fe9-e9af-436d-bc03-a004bf3aba69'::uuid,
      '2203b735-11cd-47d9-ad5a-e398d6f9bf15'::uuid,
      '2b7048ee-eb2b-41e4-ac40-1aaf46c712c4'::uuid,
      '316c36f3-295f-497b-baf1-6b590ba32d62'::uuid,
      '316d3ac3-eb55-4322-a3c3-2c1ade754de0'::uuid,
      '3a55a384-bc6b-4941-8e5c-fe56c6bf1200'::uuid,
      '3b515330-8fdc-465a-978e-9a260e0ea1a9'::uuid,
      '3b5cd2ae-4a27-4e52-b0eb-4b119337bf28'::uuid,
      '463598cb-1e9d-49ab-8693-727c9742330e'::uuid,
      '47332872-b1eb-4a64-a2b6-58df13f4f8d4'::uuid,
      '474ec536-69bb-4f0a-ad7a-39d2950ba2b6'::uuid,
      '4baa916e-50b0-4c3b-a0f8-2fe27b2a411d'::uuid,
      '4d1da529-378a-4e8d-88e9-66c3f15adbda'::uuid,
      '50e25d15-4266-49ba-97b9-bc4c3a6a3128'::uuid,
      '51660f3d-473c-4169-a953-fc9fad436417'::uuid,
      '55aeee02-a5bf-44e6-b678-d29546db061e'::uuid,
      '5a6563d8-c305-4f41-a0fc-eb5161c2bc96'::uuid,
      '5b441457-1463-49de-a435-bfd03542f211'::uuid,
      '6abf2ba5-f3af-435f-92a4-67720ddfe5d7'::uuid,
      '75b2d10a-df6d-497c-b5cc-d1b55c6a4ab9'::uuid,
      '781db119-48a2-4574-b081-9d9fae7810bf'::uuid,
      '806923a6-81d9-4547-8638-10be6c6ae44a'::uuid,
      '8666fbd0-2de6-497b-b0ab-0ad295fae04d'::uuid,
      '9135bd65-7650-417d-9790-4e94a82a821b'::uuid,
      'a62782e8-e5d2-409b-ac00-3be6a5249e5c'::uuid,
      'ad783b94-0cf0-4f58-9694-fe2c51bb4826'::uuid,
      'b1007630-9edc-4f73-8513-37eb9edc94e1'::uuid,
      'b2a777f9-acfe-463a-afd5-f5e38f9418de'::uuid,
      'b5493ff6-5eaf-425b-ba8d-05f7f9b528b9'::uuid,
      'b56a10e7-3ab9-4de8-8090-27467cbbfc05'::uuid,
      'b9f72297-fec7-464f-b015-56c8ff6527be'::uuid,
      'c0af826a-4c19-401a-9add-b8e7ea49877e'::uuid,
      'd4039107-076a-4d73-9530-317446d1c16a'::uuid,
      'e595dddd-c1c6-4a39-9e78-16aa6ddb801c'::uuid,
      'f0742b63-9531-43c2-8cf5-f0859563191c'::uuid,
      'f4d4c91b-9fa4-4c48-96e8-04f40d09c736'::uuid,
      'fe60c89c-45ca-4a00-a20d-fa773869fb2c'::uuid
    ]) AS id, 'phase7_severe_answer_length_giveaway'::text AS demoted_reason
  )
  UPDATE public.trivia_questions AS q
  SET
    quality_score = 4,
    daily_date = NULL,
    engine_metadata = COALESCE(q.engine_metadata, '{}'::jsonb) || jsonb_build_object(
      'demoted_reason', t.demoted_reason,
      'demoted_at', now(),
      'demoted_prior_quality_score', q.quality_score
    ),
    updated_at = now()
  FROM audit_targets AS t
  WHERE q.id = t.id
    AND q.quality_score >= 6;
  GET DIAGNOSTICS v_demoted = ROW_COUNT;

  -- 2. Rewrite third-person "Hero" to natural second-person "You" on surviving active strategy rows.
  FOR v_rec IN
    SELECT id, question, explanation, options
    FROM public.trivia_questions
    WHERE quality_score >= 6
      AND category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
      AND (
        question ~* '\yhero\y'
        OR coalesce(explanation, '') ~* '\yhero\y'
        OR coalesce(options::text, '') ~* '\yhero\y'
      )
  LOOP
    v_q := v_rec.question;
    v_exp := v_rec.explanation;
    v_opts := v_rec.options;

    IF v_q ~* '\yhero\y' THEN
    v_q := regexp_replace(v_q, '\yThe\s+hero''s\y', 'Your', 'g');
    v_q := regexp_replace(v_q, '\ythe\s+hero''s\y', 'your', 'gi');
    v_q := regexp_replace(v_q, '\yThe\s+hero\s+holds\y', 'You hold', 'g');
    v_q := regexp_replace(v_q, '\ythe\s+hero\s+holds\y', 'you hold', 'gi');
    v_q := regexp_replace(v_q, '\yThe\s+hero\s+has\y', 'You have', 'g');
    v_q := regexp_replace(v_q, '\ythe\s+hero\s+has\y', 'you have', 'gi');
    v_q := regexp_replace(v_q, '\yThe\s+hero\s+is\y', 'You are', 'g');
    v_q := regexp_replace(v_q, '\ythe\s+hero\s+is\y', 'you are', 'gi');
    v_q := regexp_replace(v_q, '\yThe\s+hero\y', 'You', 'g');
    v_q := regexp_replace(v_q, '\ythe\s+hero\y', 'you', 'gi');
    v_q := regexp_replace(v_q, '\yHero''s\y', 'Your', 'g');
    v_q := regexp_replace(v_q, '\yhero''s\y', 'your', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?SB\s+(?:holds|with)\y', 'You are in the Small Blind with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?BB\s+(?:holds|with)\y', 'You are in the Big Blind with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:on\s+(?:the\s+)?|is\s+)?(?:BTN|Button)\s+(?:holds|with)\y', 'You are on the Button with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?CO\s+(?:holds|with)\y', 'You are in the Cutoff with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?HJ\s+(?:holds|with)\y', 'You are in the Hijack with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?MP\s+(?:holds|with)\y', 'You are in Middle Position with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?UTG\s+(?:holds|with)\y', 'You are Under The Gun with', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)SB\y', 'You are in the Small Blind', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)BB\y', 'You are in the Big Blind', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:on\s+(?:the\s+)?|is\s+)(?:BTN|Button)\y', 'You are on the Button', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)CO\y', 'You are in the Cutoff', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)HJ\y', 'You are in the Hijack', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)MP\y', 'You are in Middle Position', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)UTG\y', 'You are Under The Gun', 'g');
    v_q := regexp_replace(v_q, '\yAction\s+on\s+hero\y', 'Action is on you', 'g');
    v_q := regexp_replace(v_q, '\yaction\s+on\s+hero\y', 'action is on you', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+holds\y', 'You hold', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+has\y', 'You have', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+is\y', 'You are', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+calls\y', 'You call', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+checks\y', 'You check', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+bets\y', 'You bet', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+raises\y', 'You raise', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+3-bets\y', 'You 3-bet', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+4-bets\y', 'You 4-bet', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+folds\y', 'You fold', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+opens\y', 'You open', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+shoves\y', 'You shove', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+jams\y', 'You jam', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+faces\y', 'You face', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+defends\y', 'You defend', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+limps\y', 'You limp', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+completes\y', 'You complete', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+improves\y', 'You improve', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+dominates\y', 'You dominate', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+acts\y', 'You act', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+continues\y', 'You continue', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+leads\y', 'You lead', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+probes\y', 'You probe', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+barrels\y', 'You barrel', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+check-calls\y', 'You check-call', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+check-raises\y', 'You check-raise', 'g');
    v_q := regexp_replace(v_q, '\yHero\s+check-folds\y', 'You check-fold', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+holds\y', 'you hold', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+has\y', 'you have', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+is\y', 'you are', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+calls\y', 'you call', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+checks\y', 'you check', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+bets\y', 'you bet', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+raises\y', 'you raise', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+3-bets\y', 'you 3-bet', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+4-bets\y', 'you 4-bet', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+folds\y', 'you fold', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+opens\y', 'you open', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+shoves\y', 'you shove', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+jams\y', 'you jam', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+faces\y', 'you face', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+defends\y', 'you defend', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+limps\y', 'you limp', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+completes\y', 'you complete', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+improves\y', 'you improve', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+dominates\y', 'you dominate', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+acts\y', 'you act', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+continues\y', 'you continue', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+leads\y', 'you lead', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+probes\y', 'you probe', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+barrels\y', 'you barrel', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+check-calls\y', 'you check-call', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+check-raises\y', 'you check-raise', 'g');
    v_q := regexp_replace(v_q, '\yhero\s+check-folds\y', 'you check-fold', 'g');
    v_q := regexp_replace(v_q, '\yHero\y', 'You', 'g');
    v_q := regexp_replace(v_q, '\yhero\y', 'you', 'g');
    v_q := regexp_replace(v_q, '(\yYou\s+are\s+(?:in\s+the\s+(?:Small\s+Blind|Big\s+Blind|Cutoff|Hijack)|on\s+the\s+Button|in\s+Middle\s+Position|Under\s+The\s+Gun)\s+with\s+[^.?!]{1,20}\s+and\s+)faces\y', '\1face', 'g');
    END IF;

    IF v_exp IS NOT NULL AND v_exp ~* '\yhero\y' THEN
    v_exp := regexp_replace(v_exp, '\yThe\s+hero''s\y', 'Your', 'g');
    v_exp := regexp_replace(v_exp, '\ythe\s+hero''s\y', 'your', 'gi');
    v_exp := regexp_replace(v_exp, '\yThe\s+hero\s+holds\y', 'You hold', 'g');
    v_exp := regexp_replace(v_exp, '\ythe\s+hero\s+holds\y', 'you hold', 'gi');
    v_exp := regexp_replace(v_exp, '\yThe\s+hero\s+has\y', 'You have', 'g');
    v_exp := regexp_replace(v_exp, '\ythe\s+hero\s+has\y', 'you have', 'gi');
    v_exp := regexp_replace(v_exp, '\yThe\s+hero\s+is\y', 'You are', 'g');
    v_exp := regexp_replace(v_exp, '\ythe\s+hero\s+is\y', 'you are', 'gi');
    v_exp := regexp_replace(v_exp, '\yThe\s+hero\y', 'You', 'g');
    v_exp := regexp_replace(v_exp, '\ythe\s+hero\y', 'you', 'gi');
    v_exp := regexp_replace(v_exp, '\yHero''s\y', 'Your', 'g');
    v_exp := regexp_replace(v_exp, '\yhero''s\y', 'your', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?SB\s+(?:holds|with)\y', 'You are in the Small Blind with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?BB\s+(?:holds|with)\y', 'You are in the Big Blind with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:on\s+(?:the\s+)?|is\s+)?(?:BTN|Button)\s+(?:holds|with)\y', 'You are on the Button with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?CO\s+(?:holds|with)\y', 'You are in the Cutoff with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?HJ\s+(?:holds|with)\y', 'You are in the Hijack with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?MP\s+(?:holds|with)\y', 'You are in Middle Position with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?UTG\s+(?:holds|with)\y', 'You are Under The Gun with', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)SB\y', 'You are in the Small Blind', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)BB\y', 'You are in the Big Blind', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:on\s+(?:the\s+)?|is\s+)(?:BTN|Button)\y', 'You are on the Button', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)CO\y', 'You are in the Cutoff', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)HJ\y', 'You are in the Hijack', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)MP\y', 'You are in Middle Position', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)UTG\y', 'You are Under The Gun', 'g');
    v_exp := regexp_replace(v_exp, '\yAction\s+on\s+hero\y', 'Action is on you', 'g');
    v_exp := regexp_replace(v_exp, '\yaction\s+on\s+hero\y', 'action is on you', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+holds\y', 'You hold', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+has\y', 'You have', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+is\y', 'You are', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+calls\y', 'You call', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+checks\y', 'You check', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+bets\y', 'You bet', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+raises\y', 'You raise', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+3-bets\y', 'You 3-bet', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+4-bets\y', 'You 4-bet', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+folds\y', 'You fold', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+opens\y', 'You open', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+shoves\y', 'You shove', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+jams\y', 'You jam', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+faces\y', 'You face', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+defends\y', 'You defend', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+limps\y', 'You limp', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+completes\y', 'You complete', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+improves\y', 'You improve', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+dominates\y', 'You dominate', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+acts\y', 'You act', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+continues\y', 'You continue', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+leads\y', 'You lead', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+probes\y', 'You probe', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+barrels\y', 'You barrel', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+check-calls\y', 'You check-call', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+check-raises\y', 'You check-raise', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\s+check-folds\y', 'You check-fold', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+holds\y', 'you hold', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+has\y', 'you have', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+is\y', 'you are', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+calls\y', 'you call', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+checks\y', 'you check', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+bets\y', 'you bet', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+raises\y', 'you raise', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+3-bets\y', 'you 3-bet', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+4-bets\y', 'you 4-bet', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+folds\y', 'you fold', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+opens\y', 'you open', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+shoves\y', 'you shove', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+jams\y', 'you jam', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+faces\y', 'you face', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+defends\y', 'you defend', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+limps\y', 'you limp', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+completes\y', 'you complete', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+improves\y', 'you improve', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+dominates\y', 'you dominate', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+acts\y', 'you act', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+continues\y', 'you continue', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+leads\y', 'you lead', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+probes\y', 'you probe', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+barrels\y', 'you barrel', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+check-calls\y', 'you check-call', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+check-raises\y', 'you check-raise', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\s+check-folds\y', 'you check-fold', 'g');
    v_exp := regexp_replace(v_exp, '\yHero\y', 'You', 'g');
    v_exp := regexp_replace(v_exp, '\yhero\y', 'you', 'g');
    v_exp := regexp_replace(v_exp, '(\yYou\s+are\s+(?:in\s+the\s+(?:Small\s+Blind|Big\s+Blind|Cutoff|Hijack)|on\s+the\s+Button|in\s+Middle\s+Position|Under\s+The\s+Gun)\s+with\s+[^.?!]{1,20}\s+and\s+)faces\y', '\1face', 'g');
    END IF;

    IF v_opts IS NOT NULL AND jsonb_typeof(v_opts) = 'array' AND v_opts::text ~* '\yhero\y' THEN
      v_opt_arr := ARRAY[]::text[];
      FOR v_i IN 0..(jsonb_array_length(v_opts) - 1) LOOP
        v_opt_val := v_opts ->> v_i;
        IF v_opt_val ~* '\yhero\y' THEN
    v_opt_val := regexp_replace(v_opt_val, '\yThe\s+hero''s\y', 'Your', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\ythe\s+hero''s\y', 'your', 'gi');
    v_opt_val := regexp_replace(v_opt_val, '\yThe\s+hero\s+holds\y', 'You hold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\ythe\s+hero\s+holds\y', 'you hold', 'gi');
    v_opt_val := regexp_replace(v_opt_val, '\yThe\s+hero\s+has\y', 'You have', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\ythe\s+hero\s+has\y', 'you have', 'gi');
    v_opt_val := regexp_replace(v_opt_val, '\yThe\s+hero\s+is\y', 'You are', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\ythe\s+hero\s+is\y', 'you are', 'gi');
    v_opt_val := regexp_replace(v_opt_val, '\yThe\s+hero\y', 'You', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\ythe\s+hero\y', 'you', 'gi');
    v_opt_val := regexp_replace(v_opt_val, '\yHero''s\y', 'Your', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero''s\y', 'your', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?SB\s+(?:holds|with)\y', 'You are in the Small Blind with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?BB\s+(?:holds|with)\y', 'You are in the Big Blind with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:on\s+(?:the\s+)?|is\s+)?(?:BTN|Button)\s+(?:holds|with)\y', 'You are on the Button with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?CO\s+(?:holds|with)\y', 'You are in the Cutoff with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?HJ\s+(?:holds|with)\y', 'You are in the Hijack with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?MP\s+(?:holds|with)\y', 'You are in Middle Position with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)?UTG\s+(?:holds|with)\y', 'You are Under The Gun with', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)SB\y', 'You are in the Small Blind', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)BB\y', 'You are in the Big Blind', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:on\s+(?:the\s+)?|is\s+)(?:BTN|Button)\y', 'You are on the Button', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)CO\y', 'You are in the Cutoff', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)HJ\y', 'You are in the Hijack', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)MP\y', 'You are in Middle Position', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+(?:in\s+(?:the\s+)?|is\s+)UTG\y', 'You are Under The Gun', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yAction\s+on\s+hero\y', 'Action is on you', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yaction\s+on\s+hero\y', 'action is on you', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+holds\y', 'You hold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+has\y', 'You have', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+is\y', 'You are', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+calls\y', 'You call', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+checks\y', 'You check', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+bets\y', 'You bet', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+raises\y', 'You raise', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+3-bets\y', 'You 3-bet', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+4-bets\y', 'You 4-bet', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+folds\y', 'You fold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+opens\y', 'You open', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+shoves\y', 'You shove', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+jams\y', 'You jam', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+faces\y', 'You face', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+defends\y', 'You defend', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+limps\y', 'You limp', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+completes\y', 'You complete', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+improves\y', 'You improve', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+dominates\y', 'You dominate', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+acts\y', 'You act', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+continues\y', 'You continue', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+leads\y', 'You lead', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+probes\y', 'You probe', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+barrels\y', 'You barrel', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+check-calls\y', 'You check-call', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+check-raises\y', 'You check-raise', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\s+check-folds\y', 'You check-fold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+holds\y', 'you hold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+has\y', 'you have', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+is\y', 'you are', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+calls\y', 'you call', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+checks\y', 'you check', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+bets\y', 'you bet', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+raises\y', 'you raise', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+3-bets\y', 'you 3-bet', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+4-bets\y', 'you 4-bet', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+folds\y', 'you fold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+opens\y', 'you open', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+shoves\y', 'you shove', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+jams\y', 'you jam', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+faces\y', 'you face', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+defends\y', 'you defend', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+limps\y', 'you limp', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+completes\y', 'you complete', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+improves\y', 'you improve', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+dominates\y', 'you dominate', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+acts\y', 'you act', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+continues\y', 'you continue', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+leads\y', 'you lead', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+probes\y', 'you probe', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+barrels\y', 'you barrel', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+check-calls\y', 'you check-call', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+check-raises\y', 'you check-raise', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\s+check-folds\y', 'you check-fold', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yHero\y', 'You', 'g');
    v_opt_val := regexp_replace(v_opt_val, '\yhero\y', 'you', 'g');
    v_opt_val := regexp_replace(v_opt_val, '(\yYou\s+are\s+(?:in\s+the\s+(?:Small\s+Blind|Big\s+Blind|Cutoff|Hijack)|on\s+the\s+Button|in\s+Middle\s+Position|Under\s+The\s+Gun)\s+with\s+[^.?!]{1,20}\s+and\s+)faces\y', '\1face', 'g');
        END IF;
        v_opt_arr := array_append(v_opt_arr, v_opt_val);
      END LOOP;
      v_opts := to_jsonb(v_opt_arr);
    END IF;

    IF v_q IS DISTINCT FROM v_rec.question
       OR v_exp IS DISTINCT FROM v_rec.explanation
       OR v_opts IS DISTINCT FROM v_rec.options THEN
      UPDATE public.trivia_questions
      SET
        question = v_q,
        explanation = v_exp,
        options = v_opts,
        updated_at = now()
      WHERE id = v_rec.id;
      v_hero_rewritten := v_hero_rewritten + 1;
    END IF;
  END LOOP;

  -- 3. Normalize remaining hyphenated blind and UTG labels across question, explanation, and options.
  FOR v_rec IN
    SELECT id, question, explanation, options
    FROM public.trivia_questions
    WHERE quality_score >= 6
      AND (
        question ~* '\y(big-blind|small-blind|under-the-gun)\y'
        OR coalesce(explanation, '') ~* '\y(big-blind|small-blind|under-the-gun)\y'
        OR coalesce(options::text, '') ~* '\y(big-blind|small-blind|under-the-gun)\y'
      )
  LOOP
    v_q := regexp_replace(
      regexp_replace(
        regexp_replace(v_rec.question, '\ybig-blind\y', 'Big Blind', 'gi'),
        '\ysmall-blind\y', 'Small Blind', 'gi'
      ),
      '\yunder-the-gun\y', 'Under The Gun', 'gi'
    );
    v_exp := CASE
      WHEN v_rec.explanation IS NULL THEN NULL
      ELSE regexp_replace(
        regexp_replace(
          regexp_replace(v_rec.explanation, '\ybig-blind\y', 'Big Blind', 'gi'),
          '\ysmall-blind\y', 'Small Blind', 'gi'
        ),
        '\yunder-the-gun\y', 'Under The Gun', 'gi'
      )
    END;
    v_opts := v_rec.options;
    IF v_opts IS NOT NULL AND jsonb_typeof(v_opts) = 'array' AND v_opts::text ~* '\y(big-blind|small-blind|under-the-gun)\y' THEN
      v_opt_arr := ARRAY[]::text[];
      FOR v_i IN 0..(jsonb_array_length(v_opts) - 1) LOOP
        v_opt_val := v_opts ->> v_i;
        v_opt_val := regexp_replace(
          regexp_replace(
            regexp_replace(v_opt_val, '\ybig-blind\y', 'Big Blind', 'gi'),
            '\ysmall-blind\y', 'Small Blind', 'gi'
          ),
          '\yunder-the-gun\y', 'Under The Gun', 'gi'
        );
        v_opt_arr := array_append(v_opt_arr, v_opt_val);
      END LOOP;
      v_opts := to_jsonb(v_opt_arr);
    END IF;

    IF v_q IS DISTINCT FROM v_rec.question
       OR v_exp IS DISTINCT FROM v_rec.explanation
       OR v_opts IS DISTINCT FROM v_rec.options THEN
      UPDATE public.trivia_questions
      SET
        question = v_q,
        explanation = v_exp,
        options = v_opts,
        updated_at = now()
      WHERE id = v_rec.id;
      v_blinds_normalized := v_blinds_normalized + 1;
    END IF;
  END LOOP;

  -- 4. Post-apply assertions.
  SELECT count(*)
    INTO v_rem_audited
  FROM public.trivia_questions
  WHERE id = ANY(v_audited_ids)
    AND quality_score >= 6;

  IF v_rem_audited <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % audited defective rows remain active', v_rem_audited;
  END IF;

  SELECT count(*)
    INTO v_rem_hero
  FROM public.trivia_questions
  WHERE quality_score >= 6
    AND category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
    AND (
      question ~* '\yhero\y'
      OR coalesce(explanation, '') ~* '\yhero\y'
      OR coalesce(options::text, '') ~* '\yhero\y'
    );

  IF v_rem_hero <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active strategy rows retain third-person Hero phrasing', v_rem_hero;
  END IF;

  SELECT count(*)
    INTO v_rem_hyphen
  FROM public.trivia_questions
  WHERE quality_score >= 6
    AND (
      question ~* '\y(big-blind|small-blind|under-the-gun)\y'
      OR coalesce(explanation, '') ~* '\y(big-blind|small-blind|under-the-gun)\y'
      OR coalesce(options::text, '') ~* '\y(big-blind|small-blind|under-the-gun)\y'
    );

  IF v_rem_hyphen <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active rows retain hyphenated blind or UTG formatting', v_rem_hyphen;
  END IF;

  SELECT count(*), min(cnt)
    INTO v_cat_count, v_min_cat_count
  FROM (
    SELECT category, count(*) AS cnt
    FROM public.trivia_eligible_questions_serving_v1
    GROUP BY category
  ) s;

  SELECT category
    INTO v_min_cat_name
  FROM (
    SELECT category, count(*) AS cnt
    FROM public.trivia_eligible_questions_serving_v1
    GROUP BY category
    ORDER BY cnt ASC, category ASC
    LIMIT 1
  ) s;

  IF v_cat_count <> 10 THEN
    RAISE EXCEPTION 'post-apply assertion failed: expected 10 serving categories, found %', v_cat_count;
  END IF;

  IF v_min_cat_count IS NULL OR v_min_cat_count < 100 THEN
    RAISE EXCEPTION 'post-apply assertion failed: serving category % dropped below 100 rows (%)', coalesce(v_min_cat_name, 'unknown'), coalesce(v_min_cat_count, 0);
  END IF;

  RAISE NOTICE 'Phase 7 bank perfection: demoted % defective rows, rewrote % Hero rows to You, normalized % blind/UTG rows; all % serving categories >= 100 rows (min: % = %)',
    v_demoted, v_hero_rewritten, v_blinds_normalized, v_cat_count, v_min_cat_name, v_min_cat_count;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (not recommended: restores defective trivia rows)
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- UPDATE public.trivia_questions
-- SET
--   quality_score = COALESCE((engine_metadata->>'demoted_prior_quality_score')::integer, 7),
--   engine_metadata = engine_metadata - 'demoted_reason' - 'demoted_at' - 'demoted_prior_quality_score',
--   updated_at = now()
-- WHERE quality_score = 4
--   AND engine_metadata ? 'demoted_reason'
--   AND engine_metadata->>'demoted_reason' IN (
--     'phase7_arbitrary_mixed_freq_options',
--     'phase7_blocker_not_on_board',
--     'phase7_false_two_overcards',
--     'phase7_flop_asks_river_without_cards',
--     'phase7_impossible_hand_or_action_logic',
--     'phase7_impossible_oop_ip_or_seat_order',
--     'phase7_inverted_mdf_or_ratio_math',
--     'phase7_oesd_fold_or_draw_math_hallucination',
--     'phase7_severe_answer_length_giveaway'
--   );
-- COMMIT;
