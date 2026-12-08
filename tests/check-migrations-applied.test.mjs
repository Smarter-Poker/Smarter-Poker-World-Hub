import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  catalogSourceDeclarations,
  privateCatalogProofs,
  privateCatalogRequirements,
  fetchPrivateFunctionManifest,
  compositeRpcProbeCandidates,
  declaredObjects,
  filterCrossFileDroppedRelations,
  proveCompositeRpcSignatures,
  unappliedObjects,
} from '../scripts/ci/check-migrations-applied.mjs';

const REPO = path.resolve(new URL('.', import.meta.url).pathname, '..');

const emptyLiveSchema = () => ({
  tables: new Map(),
  fns: new Set(),
  rpcArgs: new Map(),
  readOnlyRpcs: new Set(),
});

test('CHECK 17 excludes a migration-only table dropped before the final schema', () => {
  const declared = declaredObjects(`
    CREATE TABLE public.training_streak_interval_migration_v1 (
      user_id uuid PRIMARY KEY
    );
    ALTER TABLE public.training_streak_interval_migration_v1
      ADD COLUMN migrated_at timestamptz;
    DROP TABLE public.training_streak_interval_migration_v1;
  `);

  assert.deepEqual(declared.tables, []);
  assert.deepEqual(declared.columns, []);
  assert.deepEqual(unappliedObjects(declared, emptyLiveSchema()), []);
});

test('CHECK 17 still fails a true missing persistent object', () => {
  const declared = declaredObjects(`
    CREATE TABLE public.training_persistent_evidence (
      id uuid PRIMARY KEY
    );
  `);

  assert.deepEqual(declared.tables, ['training_persistent_evidence']);
  assert.deepEqual(
    unappliedObjects(declared, emptyLiveSchema()),
    [['table/view', 'training_persistent_evidence']]
  );
});

test('CHECK 17 still enforces persistent columns and RPC functions', () => {
  const declared = declaredObjects(`
    ALTER TABLE public.training_attempts
      ADD COLUMN IF NOT EXISTS durable_receipt text;
    CREATE FUNCTION public.training_missing_rpc(p_attempt_id uuid)
    RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
  `);
  const live = {
    tables: new Map([['training_attempts', new Set()]]),
    fns: new Set(),
    rpcArgs: new Map(),
  };

  assert.deepEqual(unappliedObjects(declared, live), [
    ['column', 'training_attempts.durable_receipt'],
    ['function', 'training_missing_rpc(p_attempt_id)'],
  ]);
});

test('CHECK 17 recognizes published composite row RPCs without weakening scalar signature checks', () => {
  const declared = declaredObjects(`
    CREATE FUNCTION public.legacy_transition_eligible(p_reel public.social_reels)
    RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION public.training_scalar_rpc(p_value uuid)
    RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION public.fn_video_library_publisher_is_eligible(p_profile_id uuid)
    RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  `);
  const live = {
    tables: new Map([['social_reels', new Set(['id', 'video_url'])]]),
    fns: new Set(['legacy_transition_eligible', 'training_scalar_rpc']),
    rpcArgs: new Map([
      // PostgREST expands the relation row instead of publishing `p_reel`.
      ['legacy_transition_eligible', [new Set(['id', 'video_url'])]],
      ['training_scalar_rpc', [new Set(['wrong_argument'])]],
    ]),
  };

  assert.deepEqual(unappliedObjects(declared, live), [
    ['function signature', 'training_scalar_rpc(p_value)'],
    ['function', 'fn_video_library_publisher_is_eligible(p_profile_id)'],
  ]);
});

test('CHECK 17 positively proves only the hidden stable composite overload', async () => {
  const declared = declaredObjects(`
    CREATE FUNCTION public.legacy_transition_eligible(p_post public.social_posts)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.legacy_transition_eligible(p_reel public.social_reels)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  `);
  const live = {
    tables: new Map([
      ['social_posts', new Set(['id', 'content_type'])],
      ['social_reels', new Set(['id', 'video_url'])],
    ]),
    fns: new Set(['legacy_transition_eligible']),
    rpcArgs: new Map([
      ['legacy_transition_eligible', [new Set(['id', 'content_type'])]],
    ]),
    readOnlyRpcs: new Set(['legacy_transition_eligible']),
  };

  const candidates = compositeRpcProbeCandidates(declared.fns, live);
  assert.deepEqual(candidates, [{
    name: 'legacy_transition_eligible',
    argument: 'p_reel',
    qualifiedType: 'public.social_reels',
    proofKey: 'legacy_transition_eligible(p_reel:public.social_reels)',
  }]);

  const calls = [];
  const proofs = await proveCompositeRpcSignatures(
    candidates,
    { url: 'https://project.example', key: 'test-service-key' },
    async (...args) => {
      calls.push(args);
      return { ok: true, status: 200 };
    }
  );

  assert.deepEqual([...proofs], ['legacy_transition_eligible(p_reel:public.social_reels)']);
  assert.equal(calls.length, 1);
  const [label, target, init, options] = calls[0];
  assert.equal(label, 'check-migrations-applied:legacy_transition_eligible:p_reel');
  assert.equal(target, 'https://project.example/rest/v1/rpc/legacy_transition_eligible');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.apikey, 'test-service-key');
  assert.equal(init.headers.Authorization, 'Bearer test-service-key');
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.equal(init.headers.Prefer, 'tx=rollback');
  assert.equal(init.body, '{"p_reel":null}');
  assert.deepEqual(options.returnStatuses, [300, 400, 404, 405, 406, 409, 422]);

  assert.deepEqual(unappliedObjects(declared, { ...live, compositeRpcProofs: proofs }), []);
});

test('CHECK 17 hidden composite proof is exact and non-2xx never passes', async () => {
  const declared = declaredObjects(`
    CREATE FUNCTION public.publish_video(p_reel public.social_reels)
    RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT false $$;
  `);
  const live = {
    tables: new Map([['social_reels', new Set(['id', 'video_url'])]]),
    fns: new Set(['publish_video']),
    rpcArgs: new Map([['publish_video', [new Set(['wrong_argument'])]]]),
    readOnlyRpcs: new Set(['publish_video']),
  };
  const candidates = compositeRpcProbeCandidates(declared.fns, live);

  for (const status of [300, 400, 401, 403, 404, 500]) {
    const proofs = await proveCompositeRpcSignatures(
      candidates,
      { url: 'https://project.example', key: 'test-service-key' },
      async () => ({ ok: false, status })
    );
    assert.equal(proofs.size, 0, `HTTP ${status} must not prove the overload`);
  }

  const success204 = await proveCompositeRpcSignatures(
    candidates,
    { url: 'https://project.example', key: 'test-service-key' },
    async () => ({ ok: true, status: 204 })
  );
  assert.equal(success204.size, 1);

  const wrongProof = new Set(['publish_video(p_reel:public.social_posts)']);
  assert.deepEqual(unappliedObjects(declared, { ...live, compositeRpcProofs: wrongProof }), [
    ['function signature', 'publish_video(p_reel)'],
  ]);
});

test('CHECK 17 never probes volatile, scalar, multi-argument, non-table, or non-GET RPCs', () => {
  const declared = declaredObjects(`
    CREATE FUNCTION public.volatile_composite(p_reel public.social_reels)
    RETURNS boolean LANGUAGE sql VOLATILE AS $$ SELECT false $$;
    CREATE FUNCTION public.scalar_rpc(p_reel uuid)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.multi_rpc(p_reel public.social_reels, p_flag boolean)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.non_table_rpc(p_reel public.missing_relation)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.no_get_rpc(p_reel public.social_reels)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  `);
  const names = declared.fns.map((fn) => fn.name);
  const live = {
    tables: new Map([['social_reels', new Set(['id'])]]),
    fns: new Set(names),
    rpcArgs: new Map(names.map((name) => [name, [new Set(['wrong_argument'])]])),
    readOnlyRpcs: new Set(['volatile_composite', 'scalar_rpc', 'multi_rpc', 'non_table_rpc']),
  };

  assert.deepEqual(compositeRpcProbeCandidates(declared.fns, live), []);
});

test('CHECK 17 rejects a wrong live overload for a declared composite row RPC', () => {
  const declared = declaredObjects(`
    CREATE FUNCTION public.publish_video(p_reel public.social_reels)
    RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  `);
  const live = {
    tables: new Map([['social_reels', new Set(['id', 'video_url', 'topic'])]]),
    fns: new Set(['publish_video']),
    rpcArgs: new Map([
      // A scalar overload can legitimately share a name with one composite
      // field; it is still not the declared relation-row signature.
      ['publish_video', [new Set(['id'])]],
    ]),
  };

  assert.deepEqual(unappliedObjects(declared, live), [
    ['function signature', 'publish_video(p_reel)'],
  ]);
});

test('CHECK 17 uses the last relation operation so DROP then CREATE stays required', () => {
  const declared = declaredObjects(`
    DROP TABLE IF EXISTS public.training_recreated_evidence;
    CREATE TABLE public.training_recreated_evidence (
      id uuid PRIMARY KEY
    );
  `);

  assert.deepEqual(declared.tables, ['training_recreated_evidence']);
  assert.deepEqual(
    unappliedObjects(declared, emptyLiveSchema()),
    [['table/view', 'training_recreated_evidence']]
  );
});

test('CHECK 17 uses the final CREATE in a create-drop-create lifecycle', () => {
  const declared = declaredObjects(`
    CREATE TABLE public.training_rebuilt_evidence (id uuid PRIMARY KEY);
    DROP TABLE public.training_rebuilt_evidence;
    CREATE TABLE public.training_rebuilt_evidence (id uuid PRIMARY KEY);
  `);

  assert.deepEqual(declared.tables, ['training_rebuilt_evidence']);
  assert.deepEqual(
    unappliedObjects(declared, emptyLiveSchema()),
    [['table/view', 'training_rebuilt_evidence']]
  );
});

test('CHECK 17 does not let an unrelated DROP remove a persistent declaration', () => {
  const declared = declaredObjects(`
    CREATE TABLE public.training_persistent_evidence (id uuid PRIMARY KEY);
    DROP TABLE IF EXISTS public.training_unrelated_staging;
  `);

  assert.deepEqual(declared.tables, ['training_persistent_evidence']);
});

test('CHECK 17 recognizes public schema qualifiers, IF clauses, and keyword/name case', () => {
  const declared = declaredObjects(`
    CrEaTe TaBlE iF nOt ExIsTs PuBlIc.Training_Mixed_Case (id uuid PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS PUBLIC.Training_Transient_Case (id uuid PRIMARY KEY);
    DrOp TaBlE iF ExIsTs pUbLiC.TRAINING_TRANSIENT_CASE;
  `);

  assert.deepEqual(declared.tables, ['training_mixed_case']);
  assert.deepEqual(
    unappliedObjects(declared, emptyLiveSchema()),
    [['table/view', 'training_mixed_case']]
  );
});

test('DROP text in comments, strings, and dollar bodies cannot change relation lifecycle', () => {
  const declared = declaredObjects(String.raw`
    CREATE TABLE public.training_drop_text_is_data (id uuid PRIMARY KEY);
    -- DROP TABLE public.training_drop_text_is_data;
    /* DROP TABLE IF EXISTS public.training_drop_text_is_data; */
    SELECT 'DROP TABLE public.training_drop_text_is_data;';
    DO $body$
    BEGIN
      RAISE NOTICE 'DROP TABLE public.training_drop_text_is_data;';
    END
    $body$;
  `);

  assert.deepEqual(declared.tables, ['training_drop_text_is_data']);
  assert.deepEqual(
    unappliedObjects(declared, emptyLiveSchema()),
    [['table/view', 'training_drop_text_is_data']]
  );
});

test('CHECK 17 fails closed when top-level SQL tokenization is not trustworthy', () => {
  assert.throws(
    () => declaredObjects("CREATE TABLE public.training_evidence (id uuid); SELECT 'unterminated"),
    (error) => error?.code === 'SQL_RUNNER_UNTERMINATED_SQL_TOKEN'
  );
});

test('the Phase 6 streak migration declares only its durable final relations', () => {
  const source = readFileSync(
    path.join(
      REPO,
      'supabase/migrations/20260907202000_training_streak_out_of_order_completion.sql'
    ),
    'utf8'
  );
  const declared = declaredObjects(source);

  assert.ok(declared.tables.includes('training_streak_activity_days'));
  assert.ok(!declared.tables.includes('training_streak_interval_migration_v1'));
});

test('CHECK 17 reads OUT parameters as results and stops at the header without RETURNS', () => {
  const declared = declaredObjects(`
    CREATE OR REPLACE FUNCTION public.trivia_candidates(p_profile text, p_ids uuid[],
        OUT qids uuid[], OUT tiers smallint[])
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
    BEGIN qids := '{}'; tiers := '{}'; END $$;
    CREATE OR REPLACE FUNCTION public.trivia_passes(p_secret bytea, p_qids uuid[])
    RETURNS TABLE(pos integer, question_id uuid)
    LANGUAGE sql STABLE AS $$ SELECT 1, NULL::uuid $$;
    CREATE OR REPLACE FUNCTION public.trivia_pair(p_x integer, INOUT p_total integer, OUT p_label text)
    RETURNS record LANGUAGE sql AS $$ SELECT p_total, 'x' $$;
  `);
  assert.deepEqual(declared.fns, [
    { name: 'trivia_candidates', args: ['p_profile', 'p_ids'] },
    { name: 'trivia_passes', args: ['p_secret', 'p_qids'] },
    { name: 'trivia_pair', args: ['p_x', 'p_total'] },
  ]);

  const live = {
    ...emptyLiveSchema(),
    fns: new Set(['trivia_candidates', 'trivia_passes', 'trivia_pair']),
    rpcArgs: new Map([
      ['trivia_candidates', [new Set(['p_profile', 'p_ids'])]],
      ['trivia_passes', [new Set(['p_secret', 'p_qids'])]],
      ['trivia_pair', [new Set(['p_x', 'p_total'])]],
    ]),
  };
  assert.deepEqual(unappliedObjects(declared, live), []);
  assert.deepEqual(unappliedObjects(declared, { ...live, fns: new Set(['trivia_passes', 'trivia_pair']) }), [
    ['function', 'trivia_candidates(p_profile, p_ids)'],
  ]);
});

test('CHECK 17 ignores CREATE FUNCTION text assembled inside a string for EXECUTE', () => {
  const declared = declaredObjects(`
    DO $$ BEGIN
      EXECUTE 'CREATE OR REPLACE FUNCTION public.fn_dynamic() '
              'RETURNS TABLE(x text) LANGUAGE sql AS $f$ SELECT 1 $f$';
    END $$;
  `);
  assert.deepEqual(declared.fns, []);
});


const privateSource = `CREATE OR REPLACE FUNCTION public.hidden_helper(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER AS $body$
 SELECT jsonb_build_object('id',p_id);
$body$;`;
function privateFixture() {
  const source = catalogSourceDeclarations(privateSource)[0];
  const file = 'supabase/migrations/20261117203000_fixture.sql';
  const execute = { anon: false, authenticated: false, service_role: false };
  return {
    sources: [{ file, sql: privateSource }],
    expected: [{ file, signature: source.signature, source_sha256: source.source_sha256, execute }],
    manifest: { function_contracts: [
      { schema: 'public', name: 'fn_schema_manifest', input_argument_types: [], volatility: 's', execute: { anon: false, authenticated: false, service_role: true } },
      { ...source, schema: 'public', execute: { ...execute } },
    ] },
  };
}
test('CHECK 17 private fallback proves exact source, signature, code and least-privilege ACL', () => {
  const f = privateFixture();
  const proofs = privateCatalogProofs(f.sources, f.expected, f.manifest);
  assert.equal(proofs.size, 1);
  assert.deepEqual(unappliedObjects(declaredObjects(privateSource), { ...emptyLiveSchema(), privateFunctionProofs: proofs }), []);
  f.expected[0].execute.authenticated = true;
  assert.equal(privateCatalogProofs(f.sources, f.expected, f.manifest).size, 0);
  f.manifest.function_contracts[1].execute.authenticated = true;
  assert.equal(privateCatalogProofs(f.sources, f.expected, f.manifest).size, 1, 'Explicit authenticated-only RPC can be catalog proven');
});
test('CHECK 17 private proof rejects every material contract mismatch', () => {
  for (const [field, value] of Object.entries({ schema: 'other', name: 'other', body_md5: 'wrong', input_argument_names: ['wrong'], input_argument_types: ['text'], result_type: 'text', security_definer: false, volatility: 'v', execute: { anon: true, authenticated: false, service_role: false } })) {
    const f = privateFixture(); f.manifest.function_contracts[1][field] = value;
    assert.equal(privateCatalogProofs(f.sources, f.expected, f.manifest).size, 0, field);
  }
  for (const field of ['file', 'signature', 'source_sha256']) {
    const f = privateFixture(); f.expected[0][field] = 'wrong';
    assert.equal(privateCatalogProofs(f.sources, f.expected, f.manifest).size, 0, field);
  }
  const f = privateFixture();
  assert.equal(privateCatalogProofs(f.sources, [], f.manifest).size, 0, 'Unlisted missing function never bypasses OpenAPI');
  assert.equal(privateCatalogProofs([{ ...f.sources[0], sql: privateSource.replace("'id'", "'changed'") }], f.expected, f.manifest).size, 0, 'Changed source invalidates pin');
  f.manifest.function_contracts.push(f.manifest.function_contracts[1]);
  assert.equal(privateCatalogProofs(f.sources, f.expected, f.manifest).size, 0, 'Ambiguous catalog proof fails closed');
});
test('CHECK 17 service callable RPCs and overloads cannot borrow private proof', () => {
  const f = privateFixture(); const proofs = privateCatalogProofs(f.sources, f.expected, f.manifest);
  assert.equal(unappliedObjects(declaredObjects(privateSource.replace('p_id uuid', 'p_id text')), { ...emptyLiveSchema(), privateFunctionProofs: proofs }).length, 1);
  f.expected[0].execute.service_role = true;
  f.manifest.function_contracts[1].execute.service_role = true;
  assert.equal(privateCatalogProofs(f.sources, f.expected, f.manifest).size, 0);
});
test('CHECK 17 refuses missing or browser-exposed schema manifest and only reads the manifest', async () => {
  const f = privateFixture();
  assert.throws(() => privateCatalogProofs(f.sources, f.expected, {}), /unavailable/);
  f.manifest.function_contracts[0].execute.authenticated = true;
  assert.throws(() => privateCatalogProofs(f.sources, f.expected, f.manifest), /authority changed/);
  const calls = [];
  await fetchPrivateFunctionManifest({ url: 'https://fixture.invalid', key: 'fixture' }, async (...args) => { calls.push(args); return {}; });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], 'https://fixture.invalid/rest/v1/rpc/fn_schema_manifest');
  assert.equal(calls[0][2].method, 'GET');
});

test('CHECK 17 an overgranted private function cannot pass through OpenAPI', () => {
  const f = privateFixture();
  const required = privateCatalogRequirements(f.sources, f.expected);
  f.manifest.function_contracts[1].execute.service_role = true;
  const proofs = privateCatalogProofs(f.sources, f.expected, f.manifest);
  const live = { ...emptyLiveSchema(), fns: new Set(['hidden_helper']), rpcArgs: new Map([['hidden_helper', [new Set(['p_id'])]]]), privateFunctionRequired: required, privateFunctionProofs: proofs };
  assert.equal(unappliedObjects(declaredObjects(privateSource), live)[0][0], 'private function contract');
});

test('CHECK 17 excludes a staging table created in an earlier PR migration and dropped in a later PR migration', () => {
  const part1 = 'CREATE TABLE public.staging_multi_v1 (id int PRIMARY KEY);';
  const part2 = 'DROP TABLE public.staging_multi_v1;';
  const filtered = filterCrossFileDroppedRelations([
    { file: '20261128171000_part1.sql', sql: part1, declared: declaredObjects(part1) },
    { file: '20261128172000_part2.sql', sql: part2, declared: declaredObjects(part2) },
  ]);
  assert.deepEqual(filtered[0].declared.tables, []);
  assert.deepEqual(unappliedObjects(filtered[0].declared, emptyLiveSchema()), []);

  // If recreated in a third migration, the table stays required.
  const part3 = 'CREATE TABLE public.staging_multi_v1 (id int PRIMARY KEY);';
  const recreated = filterCrossFileDroppedRelations([
    { file: '20261128171000_part1.sql', sql: part1, declared: declaredObjects(part1) },
    { file: '20261128172000_part2.sql', sql: part2, declared: declaredObjects(part2) },
    { file: '20261128173000_part3.sql', sql: part3, declared: declaredObjects(part3) },
  ]);
  assert.deepEqual(recreated[2].declared.tables, ['staging_multi_v1']);
  assert.deepEqual(unappliedObjects(recreated[2].declared, emptyLiveSchema()), [['table/view', 'staging_multi_v1']]);

  // Comma-separated multi-target DROP, quoted identifiers, UNLOGGED, and TEMP tables are handled cleanly.
  const multiCreate = 'CREATE TABLE public.stage_a (id int); CREATE UNLOGGED TABLE public.stage_b (id int);';
  const multiDrop = 'DROP TABLE IF EXISTS public.stage_a, "public"."stage_b" CASCADE; CREATE TEMP TABLE stage_a (id int);';
  const multiFiltered = filterCrossFileDroppedRelations([
    { file: '20261128171000_multi1.sql', sql: multiCreate, declared: declaredObjects(multiCreate) },
    { file: '20261128172000_multi2.sql', sql: multiDrop, declared: declaredObjects(multiDrop) },
  ]);
  assert.deepEqual(multiFiltered[0].declared.tables, []);
  assert.deepEqual(unappliedObjects(multiFiltered[0].declared, emptyLiveSchema()), []);
});
