-- ═══════════════════════════════════════════════════════════════════════
-- 20261128191500_trivia_deep_poker_evaluator_audit.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data only: no DDL, no function, no policy change)
-- AUTHOR:      Antigravity agent (poker-auditor deep hand-truth & deduplication audit, 2026-11-28)
-- AFFECTS:     public.trivia_questions (quality_score, daily_date, engine_metadata,
--              question, explanation, updated_at)
-- IRREVERSIBLE: no (every demoted row records demoted_reason, demoted_at, and
--               demoted_prior_quality_score in engine_metadata; normalized rows
--               retain prior question/explanation text in
--               public.trivia_question_revisions via trg_trivia_capture_question_revision_v1)
--
-- WHY:
--   Full deterministic forensic audit across all 8,110 active questions in
--   public.trivia_eligible_questions_serving_v1 using
--   src/lib/trivia/pokerHandTruthEvaluator.mjs + synchronized triviaValidator
--   checks + cross-pool near-duplicate detection identified 177 defective
--   or duplicate active rows that survived Phase 5:
--   - poker_eval_draw_outs_mismatch: 28 rows
--   - poker_eval_duplicate_dealt_card: 1 rows
--   - poker_eval_false_combo_draw: 1 rows
--   - poker_eval_false_dry_board: 1 rows
--   - poker_eval_false_flush_draw: 4 rows
--   - poker_eval_false_gutshot: 11 rows
--   - poker_eval_false_monotone_texture: 4 rows
--   - poker_eval_false_nut_flush_draw: 4 rows
--   - poker_eval_false_oesd: 20 rows
--   - poker_eval_false_overpair: 10 rows
--   - poker_eval_false_set: 4 rows
--   - poker_eval_false_top_pair: 11 rows
--   - poker_eval_false_two_overcards: 15 rows
--   - poker_eval_false_two_pair: 1 rows
--   - poker_eval_false_underpair: 2 rows
--   - poker_eval_gto_dry_donk_bet: 3 rows
--   - poker_eval_impossible_donk_after_check: 1 rows
--   - poker_eval_impossible_seat_order: 9 rows
--   - poker_eval_inverted_mdf_math: 5 rows
--   - poker_eval_missing_postflop_context: 1 rows
--   - poker_eval_near_duplicate_question: 41 rows
--   Additionally, 382 surviving active rows contained sloppy seat/brand
--   formatting ("Button (BTN)", "Cutoff (CO)", "Hijack (HJ)", "Small Blind (SB)",
--   "Big Blind (BB)", "Under The Gun (UTG)", "Under-the-Gun", "Small-Blind",
--   "Big-Blind", "Pokerstars", "Ultimatebet", "Partypoker").
--
-- HOW:
--   1. Pre-flight: verify public.trivia_questions columns and the serving view
--      public.trivia_eligible_questions_serving_v1 exist with expected types.
--   2. Demote all 177 explicitly audited UUIDs (grouped by exact
--      demoted_reason) where quality_score >= 6 by setting quality_score = 4,
--      daily_date = NULL, updated_at = now(), and tagging engine_metadata with
--      demoted_reason, demoted_at, and demoted_prior_quality_score.
--      Idempotent: re-running touches 0 rows because demoted rows no longer
--      satisfy quality_score >= 6.
--   3. Normalize formatting on all surviving active (quality_score >= 6) rows
--      in both question and explanation:
--      - Small-Blind -> Small Blind, Big-Blind -> Big Blind,
--        Under-the-Gun / Under-The-Gun -> Under The Gun
--      - Pokerstars -> PokerStars, Ultimatebet -> UltimateBet,
--        Partypoker -> PartyPoker
--      - Strip redundant parenthetical seat duplicates:
--        Button (BTN) -> Button, Cutoff (CO) -> Cutoff, Hijack (HJ) -> Hijack,
--        Small Blind (SB) -> Small Blind, Big Blind (BB) -> Big Blind,
--        Under The Gun (UTG) -> Under The Gun (preserving sentence casing).
--      Idempotent: normalized rows no longer match any replacement pattern.
--   4. Post-apply: assert 0 of the 177 audited UUIDs remain active,
--      0 active rows retain unnormalized seat/brand patterns, and all 10 serving
--      categories in public.trivia_eligible_questions_serving_v1 remain healthy
--      (>= 140 rows each; min category gto_scenarios = 142).
--
-- PROOF: verified live on PokerIQ-Production via supabase db query --linked
--   (dry-run ROLLBACK + live apply + second-run 0-row idempotency proof) on
--   2026-11-28. All 10 serving categories remain healthy (7,933 clean active
--   rows total; min category gto_scenarios = 142).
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
  v_normalized bigint := 0;
  v_rem_audited bigint := 0;
  v_rem_unnormalized bigint := 0;
  v_cat_count integer := 0;
  v_min_cat_count bigint := 0;
  v_min_cat_name text := NULL;
  v_audited_ids uuid[] := ARRAY[
    '0052bbf7-a115-47e2-9c1e-5988862e6dcf'::uuid,
    '018253a2-3781-4c5a-87cd-39ceb222f1a4'::uuid,
    '032b4e04-623f-49c8-9340-0ddf320fea06'::uuid,
    '051665c2-4e9c-47f0-b4fc-3f55d9ea2401'::uuid,
    '057627d2-374e-4a12-9b3a-528905845bfd'::uuid,
    '0579ba7d-2ce9-40f3-bb2b-734600c00a6e'::uuid,
    '058b063e-0f62-4e5e-beec-0a3666a7d981'::uuid,
    '08c378b1-0d89-4aeb-bac4-956f6dee89c9'::uuid,
    '08ec70ce-ffe8-4041-b079-8d994f6a69aa'::uuid,
    '0a6701c7-181d-45ea-b00e-ea5981a8d351'::uuid,
    '0e4b7887-7570-4b10-ab8a-5c34f0fcfb57'::uuid,
    '11a6a32e-b306-45d7-b921-0a1cc4799756'::uuid,
    '13fca779-eceb-4ee4-840d-95afc2389149'::uuid,
    '1765ce6d-f63f-4e36-a22b-d183a9267d7f'::uuid,
    '1a37c236-9dd6-41a3-bbd4-533a23f2dd7f'::uuid,
    '1a9c30bf-065f-43f3-ad12-3e6d97c8e8ec'::uuid,
    '1bc2ff34-03b9-400f-b8a1-7538b23c557a'::uuid,
    '1c46aadd-a0c0-48ef-b84a-a984bee441c7'::uuid,
    '1ec21149-0238-4263-b023-5ede5d11ce32'::uuid,
    '1fe9ae7e-3fee-45fd-8822-8a0c1496d688'::uuid,
    '241e9d10-9c26-4d6a-aa70-497105b54c63'::uuid,
    '2491b1d1-b3f6-4a01-a1a1-5950807c739a'::uuid,
    '25c5a7a5-69d1-4022-a646-cc2e19a6e6be'::uuid,
    '26dbc1a2-5cc8-4581-b081-88694f1d6aed'::uuid,
    '2a752b7a-cb7e-4827-84de-b5cb5ebb359e'::uuid,
    '2c8551ba-a73d-481f-848b-7571ad660b64'::uuid,
    '2d704396-4613-4c10-ad06-b0ab394eb5c5'::uuid,
    '2f45b26e-05eb-44d9-852b-e7894cda1fbe'::uuid,
    '2fb816f4-6c0d-47c8-9630-5fd2d55177f3'::uuid,
    '3064e3e3-6c01-459a-b6bf-d62a0c459895'::uuid,
    '31534486-343d-4ea7-a282-745c31d5d49f'::uuid,
    '35e7e4e0-28ff-400d-8f9e-8e1e75545e19'::uuid,
    '37ceeadf-2ef2-4102-b9c7-37f063c02ee2'::uuid,
    '3a4001d4-0dd3-4cdb-afe5-14ad8d373b75'::uuid,
    '3bb19e5e-b1c9-41aa-a3c6-40dcfbae883c'::uuid,
    '3d2cd26b-6172-4b7a-8bea-1448977b16a0'::uuid,
    '3df6c46d-0a20-41e7-b101-5f101e444708'::uuid,
    '3e79b6b3-550b-42fc-98fd-2ee283601460'::uuid,
    '3ff98ca3-644e-4099-a79e-cd8f5421e505'::uuid,
    '40311625-adb0-431f-a717-1c2b9dc84eab'::uuid,
    '4347501a-b160-4a72-848c-1e625e6ca727'::uuid,
    '43d9bd3f-70c8-4934-a373-c1504ab7e977'::uuid,
    '45eb51d1-50d0-4075-8e7c-9aa908253383'::uuid,
    '47a31c8b-227f-4550-af49-03e560f756f6'::uuid,
    '48b01b1f-0508-4692-a3de-20aff26a3ffe'::uuid,
    '4af92449-06a2-4908-844c-e3284e52f6f4'::uuid,
    '4b8bb10e-9e39-4e19-a008-2f646c6cfc04'::uuid,
    '4bb67a59-70cf-4ac9-8c04-c8140b93eaaa'::uuid,
    '4cacb6b8-d9e4-408e-8be0-9ca783e02f26'::uuid,
    '4cf56b5e-2fb1-4e47-a691-0c4de4f4ee9d'::uuid,
    '5162ed40-8336-4b15-9a5f-a5072075fd50'::uuid,
    '53a5b0f1-70ac-4290-8dc8-a9b0ed895d71'::uuid,
    '541a57c0-2939-455e-87bc-1442ee8b866d'::uuid,
    '54b0c62b-5ed7-4cff-b9d3-4bdcc3407713'::uuid,
    '56b552e3-e6fb-4a63-aefe-195f04000238'::uuid,
    '56f6ca3e-b939-459b-9a1e-8b1387eef0a7'::uuid,
    '588bf6e8-c235-41c4-af62-5caca10c378b'::uuid,
    '58a178d8-fe46-4941-9916-cb21ea6f0c2f'::uuid,
    '5c18ffbd-8bdd-4c24-b7a3-f70d77e87820'::uuid,
    '5cc4b033-1a1d-4ab4-ae8a-3733aa930df1'::uuid,
    '5ced5714-7e60-4ddb-88ba-3ddaaf56ed61'::uuid,
    '60285aea-b5bf-4b22-90a8-c2e8559075b1'::uuid,
    '625fc631-13fb-4b11-96a6-6dffb8606e8f'::uuid,
    '63762c6c-cf8b-40ba-a495-df01c52010e8'::uuid,
    '63a74d36-8316-469c-8b38-e0c7a08ee2a4'::uuid,
    '67b448a6-0a64-41e9-939c-e82409214200'::uuid,
    '68684df1-abbc-4016-a217-4f760f8c2573'::uuid,
    '6dcb5ec3-bda4-415a-8c7a-59f1f78cbe21'::uuid,
    '7064e4a6-5c06-43ee-9ea5-c37bcb852726'::uuid,
    '75998dab-c6f3-4ffc-9e53-4304ccb08f21'::uuid,
    '76ec5ad7-a687-4416-a47e-2606174e749d'::uuid,
    '78dec8e3-a83c-4f82-a65a-4bdd479be4a1'::uuid,
    '7c3e29af-7bdf-4822-826a-40d85958c1d3'::uuid,
    '7c6115ba-3784-41b8-82f8-f0c846eca701'::uuid,
    '7f3257e7-ff82-48eb-8eed-a0dcfbddf6a0'::uuid,
    '806aa505-5a12-4a55-b6ac-f93dd5bfcd90'::uuid,
    '8178eed0-9e85-4c03-8127-bf131eeb946b'::uuid,
    '83b140b1-7a5c-4cc4-871c-ff68a1bd0395'::uuid,
    '8484f4d9-2d3e-4a15-9da6-a34255cfae83'::uuid,
    '84b54a26-5847-4baf-906f-725b87df6629'::uuid,
    '8610a666-e8e9-4240-81c5-8e1fb82ae7eb'::uuid,
    '87411d2d-444e-4ea9-ac15-99bba5788322'::uuid,
    '87cf9424-321b-49af-ada1-b1ab9143d1e0'::uuid,
    '8819c811-0536-4432-9ee9-fa5a53c87a53'::uuid,
    '88f0a3d0-7dc0-4947-907a-a529a58d2c98'::uuid,
    '899228a3-e3a9-48b1-be67-476811c2b591'::uuid,
    '8a249315-d0a1-47cb-9079-7e857d588025'::uuid,
    '8c1d5831-cbb9-4f2a-9b11-065e730f3fad'::uuid,
    '8c38390f-c4b5-40fe-a165-280ee1bc059b'::uuid,
    '8fd4094f-19ec-461d-9d56-eb4033f2fa97'::uuid,
    '904a391c-ffb5-4375-a2a3-cdc9fd2045c5'::uuid,
    '906474dd-452b-4d65-9e85-71c6d0c108d1'::uuid,
    '91790120-cd76-42f1-80f6-96dc2143d11b'::uuid,
    '91836471-d6eb-41ba-ab17-e598b7b26d80'::uuid,
    '93cff54d-bbdd-45ea-8482-05fc97a4e7a5'::uuid,
    '9439bb46-c982-4656-afda-806ebe57b5fb'::uuid,
    '9547f1a3-4d9e-4d2e-b9f2-407d5d9f9347'::uuid,
    '98a3f10f-ca25-46da-9859-4c1f9db7ab56'::uuid,
    '98fb4373-dc30-4fd1-b313-27ff4706ab24'::uuid,
    '99ba77ec-4ee6-49f8-9518-003e1aeca361'::uuid,
    '9a813712-9523-4ea1-ab5b-5c69d9ee3757'::uuid,
    '9baf2be6-654b-4ed3-b97d-3055f74a2455'::uuid,
    '9c46da9d-fc62-4ffa-82e6-661811b38727'::uuid,
    '9f0b4cd7-2265-4d2f-9f6f-a8fcd332cfd5'::uuid,
    'a25eb12c-337d-40bc-8dc8-836b5988217a'::uuid,
    'a2fb7878-34bc-4575-b4f4-9ffb55561a21'::uuid,
    'a384f548-1b38-464d-a7de-26c8d92edb63'::uuid,
    'a3b0c1d6-16bc-4452-bebe-3c74979b2896'::uuid,
    'a465a9cd-aded-4c8e-9437-fb5aaff32845'::uuid,
    'a6091274-fb90-4d6a-8c5e-c3849965c34d'::uuid,
    'a62b18ac-94af-4399-94d7-b5508e725686'::uuid,
    'a63db213-24f0-48a9-bc1e-f2dca01ad029'::uuid,
    'a6560e81-810a-4b4b-8239-8708480e364c'::uuid,
    'a692c4ad-06e0-49d3-96f8-069b347006c3'::uuid,
    'a6c2237d-7d94-49c2-a25f-054d7637e0ee'::uuid,
    'a76d51f4-45a8-48ff-b7bc-053a25ce40e1'::uuid,
    'a76de6f1-6313-453f-bb52-0434a206564f'::uuid,
    'a7f341b0-f8ae-4dc0-8e29-35bddc7c4b18'::uuid,
    'a9144c02-8978-4706-9c1e-cb03083f87f1'::uuid,
    'a96b9b8e-4c3e-4edb-9e50-858c65ff4bf6'::uuid,
    'a9cab58e-c28b-44d1-b30f-e6621d625397'::uuid,
    'aa4fc460-be7f-42ce-bd00-01b43ece30e4'::uuid,
    'ab575fe5-510f-49d3-9053-db3a47212df1'::uuid,
    'ac1b11e0-de9d-4539-98f0-b726c9c4561f'::uuid,
    'ad450276-4281-4f77-89db-40ff645a1cc3'::uuid,
    'b0145f8c-a40a-4efc-90a9-5449f5c006dc'::uuid,
    'b2260a29-621f-4174-b99c-d26fd17f2e6b'::uuid,
    'b4c27183-158f-4882-8aeb-5daf618fa757'::uuid,
    'b549018c-787c-493b-9a41-24d99ad9a464'::uuid,
    'b8fccc28-b2a0-470d-bc0f-81b636b8dbf3'::uuid,
    'b913cb11-6331-41a3-94fa-36bf647c96f3'::uuid,
    'b96fa756-762c-45b7-aff5-084734f636fd'::uuid,
    'bad988a8-feaf-48fc-ba1c-ee82be1e0924'::uuid,
    'bb42c684-b5c4-47d1-8263-06e8df4f3f2a'::uuid,
    'be6ad6e3-b5f0-4877-9a14-22c170659018'::uuid,
    'c0f93626-872a-49da-badf-d3c0299196eb'::uuid,
    'c1abf2cc-7c25-468b-91e7-889f0ab29319'::uuid,
    'c2dd7f0e-153a-425f-a054-00333d2ae382'::uuid,
    'c36c4337-b1ac-4b3e-9e4e-e8bebcbc63b2'::uuid,
    'c3c0af16-1939-405b-8771-ec2fc3181b4c'::uuid,
    'c3f67f7b-3fe5-40bd-84bf-f3bfae7d6666'::uuid,
    'c6ad13df-3aa7-43b9-bf4a-df28c798d8fc'::uuid,
    'c6e4cc9d-a22c-4d74-bd23-ff38acf7998c'::uuid,
    'c6ecf356-222b-482d-a7b1-9049967eaf64'::uuid,
    'c7512fff-e00e-4a56-94ff-5c1691d1efa8'::uuid,
    'c77d3cee-94cf-4750-b328-8b45aaee4c74'::uuid,
    'c78878be-b507-4d19-b1ed-8747ae0b0eb0'::uuid,
    'c8698227-924c-4064-91b7-8c956ade544c'::uuid,
    'cbbe7dcd-e532-4e1d-8c6a-17b0bcfa4065'::uuid,
    'd005957c-59f5-4a4b-ac63-0ef37fbbc31e'::uuid,
    'd0ccd222-561f-40ca-b2f0-6d91d4a29007'::uuid,
    'd20aebac-a9f4-4d82-af91-dcbff1151378'::uuid,
    'd25bfcf0-ed8c-4190-ac75-2a43d47127d0'::uuid,
    'd4485bf3-35e7-4435-a5ba-24dfa8da8aa5'::uuid,
    'd46a916f-0a28-412d-abd5-ffd701c8e446'::uuid,
    'd501a8c3-70db-4c45-9f6c-61b7d1918b37'::uuid,
    'd7e7b624-e6eb-4006-9ee3-ee1e1c6f7f1a'::uuid,
    'da8aae9f-cd44-4ce6-a474-9681eeb1dcdc'::uuid,
    'e036c9bf-ddcc-4211-86f5-af616c2a1513'::uuid,
    'e0c3ed5a-0b69-4525-b91b-5244cfd78279'::uuid,
    'e135ff98-cbc0-4f97-b42e-0c4564b472f5'::uuid,
    'e3858373-f924-40a6-b7ec-3f2679ef5001'::uuid,
    'e44e5319-ae83-41cb-902d-f42c3ca65aac'::uuid,
    'e4541172-60d5-4e81-9482-e244dc1b8ca2'::uuid,
    'e5944ab5-72f9-43c0-adca-65c25ee44fd7'::uuid,
    'e78d116e-ad5e-4421-ae02-175150981047'::uuid,
    'e95cf825-eff5-4e52-9f90-c6c81adb246f'::uuid,
    'eb739023-ebcd-4fdb-aefe-6ebe77ea3274'::uuid,
    'eca5284c-517c-4342-beaa-b9503d7d5f7d'::uuid,
    'ecb07ffc-28b2-4505-a0b2-fe71de4acc3c'::uuid,
    'f153b44b-ecb9-49fe-8a57-d7f166cbbc99'::uuid,
    'f252b800-4a67-49f8-8063-54debab76718'::uuid,
    'f46f030f-8d3f-461f-a62c-10d544d44ccd'::uuid,
    'f734ae92-fdf4-468c-9bee-df773dc46cd3'::uuid,
    'f8fdacdb-4709-4b1f-baad-989844572c5c'::uuid,
    'fc686813-104d-43ad-9d4d-52ceaa867cc5'::uuid,
    'ffff3f6f-bb48-4e80-81ea-7c60d58c1626'::uuid
  ];
BEGIN
  -- 1. Deterministically demote all 177 audited defective/duplicate active rows.
  WITH audit_groups(demoted_reason, ids) AS (
    VALUES
      (
        'poker_eval_draw_outs_mismatch',
        ARRAY[
        '032b4e04-623f-49c8-9340-0ddf320fea06'::uuid,
        '0a6701c7-181d-45ea-b00e-ea5981a8d351'::uuid,
        '1ec21149-0238-4263-b023-5ede5d11ce32'::uuid,
        '25c5a7a5-69d1-4022-a646-cc2e19a6e6be'::uuid,
        '2fb816f4-6c0d-47c8-9630-5fd2d55177f3'::uuid,
        '31534486-343d-4ea7-a282-745c31d5d49f'::uuid,
        '37ceeadf-2ef2-4102-b9c7-37f063c02ee2'::uuid,
        '48b01b1f-0508-4692-a3de-20aff26a3ffe'::uuid,
        '4af92449-06a2-4908-844c-e3284e52f6f4'::uuid,
        '4bb67a59-70cf-4ac9-8c04-c8140b93eaaa'::uuid,
        '5162ed40-8336-4b15-9a5f-a5072075fd50'::uuid,
        '56b552e3-e6fb-4a63-aefe-195f04000238'::uuid,
        '6dcb5ec3-bda4-415a-8c7a-59f1f78cbe21'::uuid,
        '75998dab-c6f3-4ffc-9e53-4304ccb08f21'::uuid,
        '8178eed0-9e85-4c03-8127-bf131eeb946b'::uuid,
        '83b140b1-7a5c-4cc4-871c-ff68a1bd0395'::uuid,
        '8c1d5831-cbb9-4f2a-9b11-065e730f3fad'::uuid,
        '91790120-cd76-42f1-80f6-96dc2143d11b'::uuid,
        '9547f1a3-4d9e-4d2e-b9f2-407d5d9f9347'::uuid,
        'a2fb7878-34bc-4575-b4f4-9ffb55561a21'::uuid,
        'b4c27183-158f-4882-8aeb-5daf618fa757'::uuid,
        'd20aebac-a9f4-4d82-af91-dcbff1151378'::uuid,
        'e135ff98-cbc0-4f97-b42e-0c4564b472f5'::uuid,
        'e5944ab5-72f9-43c0-adca-65c25ee44fd7'::uuid,
        'e78d116e-ad5e-4421-ae02-175150981047'::uuid,
        'e95cf825-eff5-4e52-9f90-c6c81adb246f'::uuid,
        'eca5284c-517c-4342-beaa-b9503d7d5f7d'::uuid,
        'f252b800-4a67-49f8-8063-54debab76718'::uuid
        ]
      ),
      (
        'poker_eval_duplicate_dealt_card',
        ARRAY[
        '3a4001d4-0dd3-4cdb-afe5-14ad8d373b75'::uuid
        ]
      ),
      (
        'poker_eval_false_combo_draw',
        ARRAY[
        '4cf56b5e-2fb1-4e47-a691-0c4de4f4ee9d'::uuid
        ]
      ),
      (
        'poker_eval_false_dry_board',
        ARRAY[
        '45eb51d1-50d0-4075-8e7c-9aa908253383'::uuid
        ]
      ),
      (
        'poker_eval_false_flush_draw',
        ARRAY[
        '47a31c8b-227f-4550-af49-03e560f756f6'::uuid,
        '806aa505-5a12-4a55-b6ac-f93dd5bfcd90'::uuid,
        '88f0a3d0-7dc0-4947-907a-a529a58d2c98'::uuid,
        'a96b9b8e-4c3e-4edb-9e50-858c65ff4bf6'::uuid
        ]
      ),
      (
        'poker_eval_false_gutshot',
        ARRAY[
        '1765ce6d-f63f-4e36-a22b-d183a9267d7f'::uuid,
        '625fc631-13fb-4b11-96a6-6dffb8606e8f'::uuid,
        '904a391c-ffb5-4375-a2a3-cdc9fd2045c5'::uuid,
        '9c46da9d-fc62-4ffa-82e6-661811b38727'::uuid,
        'ab575fe5-510f-49d3-9053-db3a47212df1'::uuid,
        'ad450276-4281-4f77-89db-40ff645a1cc3'::uuid,
        'b0145f8c-a40a-4efc-90a9-5449f5c006dc'::uuid,
        'b2260a29-621f-4174-b99c-d26fd17f2e6b'::uuid,
        'c0f93626-872a-49da-badf-d3c0299196eb'::uuid,
        'd4485bf3-35e7-4435-a5ba-24dfa8da8aa5'::uuid,
        'e3858373-f924-40a6-b7ec-3f2679ef5001'::uuid
        ]
      ),
      (
        'poker_eval_false_monotone_texture',
        ARRAY[
        '3df6c46d-0a20-41e7-b101-5f101e444708'::uuid,
        '7f3257e7-ff82-48eb-8eed-a0dcfbddf6a0'::uuid,
        'a76de6f1-6313-453f-bb52-0434a206564f'::uuid,
        'f8fdacdb-4709-4b1f-baad-989844572c5c'::uuid
        ]
      ),
      (
        'poker_eval_false_nut_flush_draw',
        ARRAY[
        '241e9d10-9c26-4d6a-aa70-497105b54c63'::uuid,
        '93cff54d-bbdd-45ea-8482-05fc97a4e7a5'::uuid,
        '9a813712-9523-4ea1-ab5b-5c69d9ee3757'::uuid,
        'b549018c-787c-493b-9a41-24d99ad9a464'::uuid
        ]
      ),
      (
        'poker_eval_false_oesd',
        ARRAY[
        '051665c2-4e9c-47f0-b4fc-3f55d9ea2401'::uuid,
        '057627d2-374e-4a12-9b3a-528905845bfd'::uuid,
        '11a6a32e-b306-45d7-b921-0a1cc4799756'::uuid,
        '2d704396-4613-4c10-ad06-b0ab394eb5c5'::uuid,
        '3bb19e5e-b1c9-41aa-a3c6-40dcfbae883c'::uuid,
        '541a57c0-2939-455e-87bc-1442ee8b866d'::uuid,
        '588bf6e8-c235-41c4-af62-5caca10c378b'::uuid,
        '58a178d8-fe46-4941-9916-cb21ea6f0c2f'::uuid,
        '63762c6c-cf8b-40ba-a495-df01c52010e8'::uuid,
        '87cf9424-321b-49af-ada1-b1ab9143d1e0'::uuid,
        '9439bb46-c982-4656-afda-806ebe57b5fb'::uuid,
        '9f0b4cd7-2265-4d2f-9f6f-a8fcd332cfd5'::uuid,
        'a9144c02-8978-4706-9c1e-cb03083f87f1'::uuid,
        'aa4fc460-be7f-42ce-bd00-01b43ece30e4'::uuid,
        'b913cb11-6331-41a3-94fa-36bf647c96f3'::uuid,
        'bad988a8-feaf-48fc-ba1c-ee82be1e0924'::uuid,
        'be6ad6e3-b5f0-4877-9a14-22c170659018'::uuid,
        'c3c0af16-1939-405b-8771-ec2fc3181b4c'::uuid,
        'd7e7b624-e6eb-4006-9ee3-ee1e1c6f7f1a'::uuid,
        'e44e5319-ae83-41cb-902d-f42c3ca65aac'::uuid
        ]
      ),
      (
        'poker_eval_false_overpair',
        ARRAY[
        '0052bbf7-a115-47e2-9c1e-5988862e6dcf'::uuid,
        '2491b1d1-b3f6-4a01-a1a1-5950807c739a'::uuid,
        '2a752b7a-cb7e-4827-84de-b5cb5ebb359e'::uuid,
        '3064e3e3-6c01-459a-b6bf-d62a0c459895'::uuid,
        '40311625-adb0-431f-a717-1c2b9dc84eab'::uuid,
        '84b54a26-5847-4baf-906f-725b87df6629'::uuid,
        'a384f548-1b38-464d-a7de-26c8d92edb63'::uuid,
        'b96fa756-762c-45b7-aff5-084734f636fd'::uuid,
        'c6ad13df-3aa7-43b9-bf4a-df28c798d8fc'::uuid,
        'eb739023-ebcd-4fdb-aefe-6ebe77ea3274'::uuid
        ]
      ),
      (
        'poker_eval_false_set',
        ARRAY[
        '3ff98ca3-644e-4099-a79e-cd8f5421e505'::uuid,
        '53a5b0f1-70ac-4290-8dc8-a9b0ed895d71'::uuid,
        '63a74d36-8316-469c-8b38-e0c7a08ee2a4'::uuid,
        'd0ccd222-561f-40ca-b2f0-6d91d4a29007'::uuid
        ]
      ),
      (
        'poker_eval_false_top_pair',
        ARRAY[
        '0e4b7887-7570-4b10-ab8a-5c34f0fcfb57'::uuid,
        '1c46aadd-a0c0-48ef-b84a-a984bee441c7'::uuid,
        '2f45b26e-05eb-44d9-852b-e7894cda1fbe'::uuid,
        '78dec8e3-a83c-4f82-a65a-4bdd479be4a1'::uuid,
        '8484f4d9-2d3e-4a15-9da6-a34255cfae83'::uuid,
        '98fb4373-dc30-4fd1-b313-27ff4706ab24'::uuid,
        'a3b0c1d6-16bc-4452-bebe-3c74979b2896'::uuid,
        'a63db213-24f0-48a9-bc1e-f2dca01ad029'::uuid,
        'a6c2237d-7d94-49c2-a25f-054d7637e0ee'::uuid,
        'd501a8c3-70db-4c45-9f6c-61b7d1918b37'::uuid,
        'f46f030f-8d3f-461f-a62c-10d544d44ccd'::uuid
        ]
      ),
      (
        'poker_eval_false_two_overcards',
        ARRAY[
        '13fca779-eceb-4ee4-840d-95afc2389149'::uuid,
        '26dbc1a2-5cc8-4581-b081-88694f1d6aed'::uuid,
        '35e7e4e0-28ff-400d-8f9e-8e1e75545e19'::uuid,
        '3e79b6b3-550b-42fc-98fd-2ee283601460'::uuid,
        '5cc4b033-1a1d-4ab4-ae8a-3733aa930df1'::uuid,
        '68684df1-abbc-4016-a217-4f760f8c2573'::uuid,
        '7c6115ba-3784-41b8-82f8-f0c846eca701'::uuid,
        '87411d2d-444e-4ea9-ac15-99bba5788322'::uuid,
        '98a3f10f-ca25-46da-9859-4c1f9db7ab56'::uuid,
        'a62b18ac-94af-4399-94d7-b5508e725686'::uuid,
        'a6560e81-810a-4b4b-8239-8708480e364c'::uuid,
        'c1abf2cc-7c25-468b-91e7-889f0ab29319'::uuid,
        'c7512fff-e00e-4a56-94ff-5c1691d1efa8'::uuid,
        'fc686813-104d-43ad-9d4d-52ceaa867cc5'::uuid,
        'ffff3f6f-bb48-4e80-81ea-7c60d58c1626'::uuid
        ]
      ),
      (
        'poker_eval_false_two_pair',
        ARRAY[
        'd005957c-59f5-4a4b-ac63-0ef37fbbc31e'::uuid
        ]
      ),
      (
        'poker_eval_false_underpair',
        ARRAY[
        '54b0c62b-5ed7-4cff-b9d3-4bdcc3407713'::uuid,
        'da8aae9f-cd44-4ce6-a474-9681eeb1dcdc'::uuid
        ]
      ),
      (
        'poker_eval_gto_dry_donk_bet',
        ARRAY[
        '058b063e-0f62-4e5e-beec-0a3666a7d981'::uuid,
        '67b448a6-0a64-41e9-939c-e82409214200'::uuid,
        'a25eb12c-337d-40bc-8dc8-836b5988217a'::uuid
        ]
      ),
      (
        'poker_eval_impossible_donk_after_check',
        ARRAY[
        'a465a9cd-aded-4c8e-9437-fb5aaff32845'::uuid
        ]
      ),
      (
        'poker_eval_impossible_seat_order',
        ARRAY[
        '08c378b1-0d89-4aeb-bac4-956f6dee89c9'::uuid,
        '1a37c236-9dd6-41a3-bbd4-533a23f2dd7f'::uuid,
        '1fe9ae7e-3fee-45fd-8822-8a0c1496d688'::uuid,
        '4b8bb10e-9e39-4e19-a008-2f646c6cfc04'::uuid,
        '91836471-d6eb-41ba-ab17-e598b7b26d80'::uuid,
        'c2dd7f0e-153a-425f-a054-00333d2ae382'::uuid,
        'c6e4cc9d-a22c-4d74-bd23-ff38acf7998c'::uuid,
        'cbbe7dcd-e532-4e1d-8c6a-17b0bcfa4065'::uuid,
        'd25bfcf0-ed8c-4190-ac75-2a43d47127d0'::uuid
        ]
      ),
      (
        'poker_eval_inverted_mdf_math',
        ARRAY[
        '018253a2-3781-4c5a-87cd-39ceb222f1a4'::uuid,
        '8c38390f-c4b5-40fe-a165-280ee1bc059b'::uuid,
        'a6091274-fb90-4d6a-8c5e-c3849965c34d'::uuid,
        'c36c4337-b1ac-4b3e-9e4e-e8bebcbc63b2'::uuid,
        'ecb07ffc-28b2-4505-a0b2-fe71de4acc3c'::uuid
        ]
      ),
      (
        'poker_eval_missing_postflop_context',
        ARRAY[
        '56f6ca3e-b939-459b-9a1e-8b1387eef0a7'::uuid
        ]
      ),
      (
        'poker_eval_near_duplicate_question',
        ARRAY[
        '0579ba7d-2ce9-40f3-bb2b-734600c00a6e'::uuid,
        '08ec70ce-ffe8-4041-b079-8d994f6a69aa'::uuid,
        '1a9c30bf-065f-43f3-ad12-3e6d97c8e8ec'::uuid,
        '1bc2ff34-03b9-400f-b8a1-7538b23c557a'::uuid,
        '2c8551ba-a73d-481f-848b-7571ad660b64'::uuid,
        '3d2cd26b-6172-4b7a-8bea-1448977b16a0'::uuid,
        '4347501a-b160-4a72-848c-1e625e6ca727'::uuid,
        '43d9bd3f-70c8-4934-a373-c1504ab7e977'::uuid,
        '4cacb6b8-d9e4-408e-8be0-9ca783e02f26'::uuid,
        '5c18ffbd-8bdd-4c24-b7a3-f70d77e87820'::uuid,
        '5ced5714-7e60-4ddb-88ba-3ddaaf56ed61'::uuid,
        '60285aea-b5bf-4b22-90a8-c2e8559075b1'::uuid,
        '7064e4a6-5c06-43ee-9ea5-c37bcb852726'::uuid,
        '76ec5ad7-a687-4416-a47e-2606174e749d'::uuid,
        '7c3e29af-7bdf-4822-826a-40d85958c1d3'::uuid,
        '8610a666-e8e9-4240-81c5-8e1fb82ae7eb'::uuid,
        '8819c811-0536-4432-9ee9-fa5a53c87a53'::uuid,
        '899228a3-e3a9-48b1-be67-476811c2b591'::uuid,
        '8a249315-d0a1-47cb-9079-7e857d588025'::uuid,
        '8fd4094f-19ec-461d-9d56-eb4033f2fa97'::uuid,
        '906474dd-452b-4d65-9e85-71c6d0c108d1'::uuid,
        '99ba77ec-4ee6-49f8-9518-003e1aeca361'::uuid,
        '9baf2be6-654b-4ed3-b97d-3055f74a2455'::uuid,
        'a692c4ad-06e0-49d3-96f8-069b347006c3'::uuid,
        'a76d51f4-45a8-48ff-b7bc-053a25ce40e1'::uuid,
        'a7f341b0-f8ae-4dc0-8e29-35bddc7c4b18'::uuid,
        'a9cab58e-c28b-44d1-b30f-e6621d625397'::uuid,
        'ac1b11e0-de9d-4539-98f0-b726c9c4561f'::uuid,
        'b8fccc28-b2a0-470d-bc0f-81b636b8dbf3'::uuid,
        'bb42c684-b5c4-47d1-8263-06e8df4f3f2a'::uuid,
        'c3f67f7b-3fe5-40bd-84bf-f3bfae7d6666'::uuid,
        'c6ecf356-222b-482d-a7b1-9049967eaf64'::uuid,
        'c77d3cee-94cf-4750-b328-8b45aaee4c74'::uuid,
        'c78878be-b507-4d19-b1ed-8747ae0b0eb0'::uuid,
        'c8698227-924c-4064-91b7-8c956ade544c'::uuid,
        'd46a916f-0a28-412d-abd5-ffd701c8e446'::uuid,
        'e036c9bf-ddcc-4211-86f5-af616c2a1513'::uuid,
        'e0c3ed5a-0b69-4525-b91b-5244cfd78279'::uuid,
        'e4541172-60d5-4e81-9482-e244dc1b8ca2'::uuid,
        'f153b44b-ecb9-49fe-8a57-d7f166cbbc99'::uuid,
        'f734ae92-fdf4-468c-9bee-df773dc46cd3'::uuid
        ]
      )
  ),
  audit_targets AS (
    SELECT g.demoted_reason, unnest(g.ids) AS id
    FROM audit_groups g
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

  -- 2. Normalize sloppy seat/brand formatting on all surviving active rows.
  WITH norm AS (
    SELECT
      id,
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(
                      regexp_replace(
                        regexp_replace(
                          regexp_replace(
                            regexp_replace(
                              question,
                              '\ySmall-Blind\y', 'Small Blind', 'gi'
                            ),
                            '\yBig-Blind\y', 'Big Blind', 'gi'
                          ),
                          '\yUnder-the-Gun\y', 'Under The Gun', 'gi'
                        ),
                        '\yPokerstars\y', 'PokerStars', 'g'
                      ),
                      '\yUltimatebet\y', 'UltimateBet', 'g'
                    ),
                    '\yPartypoker\y', 'PartyPoker', 'g'
                  ),
                  '\y([Bb]utton)\s*\(BTN\)', '\1', 'g'
                ),
                '\y([Cc]utoff)\s*\(CO\)', '\1', 'g'
              ),
              '\y([Hh]ijack)\s*\(HJ\)', '\1', 'g'
            ),
            '\y([Ss]mall\s+[Bb]lind)\s*\(SB\)', '\1', 'g'
          ),
          '\y([Bb]ig\s+[Bb]lind)\s*\(BB\)', '\1', 'g'
        ),
        '\y([Uu]nder\s+[Tt]he\s+[Gg]un)\s*\(UTG\)', '\1', 'g'
      ) AS new_question,
      CASE
        WHEN explanation IS NULL THEN NULL
        ELSE regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(
                      regexp_replace(
                        regexp_replace(
                          regexp_replace(
                            regexp_replace(
                              regexp_replace(
                                explanation,
                                '\ySmall-Blind\y', 'Small Blind', 'gi'
                              ),
                              '\yBig-Blind\y', 'Big Blind', 'gi'
                            ),
                            '\yUnder-the-Gun\y', 'Under The Gun', 'gi'
                          ),
                          '\yPokerstars\y', 'PokerStars', 'g'
                        ),
                        '\yUltimatebet\y', 'UltimateBet', 'g'
                      ),
                      '\yPartypoker\y', 'PartyPoker', 'g'
                    ),
                    '\y([Bb]utton)\s*\(BTN\)', '\1', 'g'
                  ),
                  '\y([Cc]utoff)\s*\(CO\)', '\1', 'g'
                ),
                '\y([Hh]ijack)\s*\(HJ\)', '\1', 'g'
              ),
              '\y([Ss]mall\s+[Bb]lind)\s*\(SB\)', '\1', 'g'
            ),
            '\y([Bb]ig\s+[Bb]lind)\s*\(BB\)', '\1', 'g'
          ),
          '\y([Uu]nder\s+[Tt]he\s+[Gg]un)\s*\(UTG\)', '\1', 'g'
        )
      END AS new_explanation
    FROM public.trivia_questions
    WHERE quality_score >= 6
  )
  UPDATE public.trivia_questions AS q
  SET
    question = n.new_question,
    explanation = n.new_explanation,
    updated_at = now()
  FROM norm AS n
  WHERE q.id = n.id
    AND (
      q.question IS DISTINCT FROM n.new_question
      OR q.explanation IS DISTINCT FROM n.new_explanation
    );
  GET DIAGNOSTICS v_normalized = ROW_COUNT;

  -- 3. Post-apply assertions.
  SELECT count(*)
    INTO v_rem_audited
  FROM public.trivia_questions
  WHERE id = ANY(v_audited_ids)
    AND quality_score >= 6;

  IF v_rem_audited <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % audited defective/duplicate rows remain active', v_rem_audited;
  END IF;

  SELECT count(*)
    INTO v_rem_unnormalized
  FROM public.trivia_questions
  WHERE quality_score >= 6
    AND (
      question ~* '\y(Small-Blind|Big-Blind|Under-the-Gun)\y'
      OR question ~ '\y(Pokerstars|Ultimatebet|Partypoker)\y'
      OR question ~ '\y([Bb]utton\s*\(BTN\)|[Cc]utoff\s*\(CO\)|[Hh]ijack\s*\(HJ\)|[Ss]mall\s+[Bb]lind\s*\(SB\)|[Bb]ig\s+[Bb]lind\s*\(BB\)|[Uu]nder\s+[Tt]he\s+[Gg]un\s*\(UTG\))'
      OR coalesce(explanation, '') ~* '\y(Small-Blind|Big-Blind|Under-the-Gun)\y'
      OR coalesce(explanation, '') ~ '\y(Pokerstars|Ultimatebet|Partypoker)\y'
      OR coalesce(explanation, '') ~ '\y([Bb]utton\s*\(BTN\)|[Cc]utoff\s*\(CO\)|[Hh]ijack\s*\(HJ\)|[Ss]mall\s+[Bb]lind\s*\(SB\)|[Bb]ig\s+[Bb]lind\s*\(BB\)|[Uu]nder\s+[Tt]he\s+[Gg]un\s*\(UTG\))'
    );

  IF v_rem_unnormalized <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active rows retain unnormalized seat or brand formatting', v_rem_unnormalized;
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

  IF v_min_cat_count IS NULL OR v_min_cat_count < 140 THEN
    RAISE EXCEPTION 'post-apply assertion failed: serving category % dropped below 140 rows (%)', coalesce(v_min_cat_name, 'unknown'), coalesce(v_min_cat_count, 0);
  END IF;

  RAISE NOTICE 'demoted % audited defective/duplicate trivia rows; normalized % seat/brand rows; all % serving categories >= 140 rows (min: % = %)',
    v_demoted, v_normalized, v_cat_count, v_min_cat_name, v_min_cat_count;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (not recommended: restores poker-defective or duplicate trivia rows)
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
--     'poker_eval_draw_outs_mismatch',
--     'poker_eval_duplicate_dealt_card',
--     'poker_eval_false_combo_draw',
--     'poker_eval_false_dry_board',
--     'poker_eval_false_flush_draw',
--     'poker_eval_false_gutshot',
--     'poker_eval_false_monotone_texture',
--     'poker_eval_false_nut_flush_draw',
--     'poker_eval_false_oesd',
--     'poker_eval_false_overpair',
--     'poker_eval_false_set',
--     'poker_eval_false_top_pair',
--     'poker_eval_false_two_overcards',
--     'poker_eval_false_two_pair',
--     'poker_eval_false_underpair',
--     'poker_eval_gto_dry_donk_bet',
--     'poker_eval_impossible_donk_after_check',
--     'poker_eval_impossible_seat_order',
--     'poker_eval_inverted_mdf_math',
--     'poker_eval_missing_postflop_context',
--     'poker_eval_near_duplicate_question'
--   );
-- COMMIT;
