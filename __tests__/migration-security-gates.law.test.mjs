// THE 2026-12-10 SECURITY SWEEPS ARE PERMANENT GATES (law).
//
// That night's secret sweep (gitleaks over the tree and ~2,000 commits) and
// database advisor triage were run by hand. This pins what replaced them:
//   - CHECK 31a in the required Pre-Deploy Safety Checks runs
//     scripts/ci/gitleaks-pr-scan.sh over the commits a pull request adds,
//     with a pinned, checksum-verified gitleaks and .gitleaks.toml;
//   - CHECK 31b runs scripts/ci/migration-security-lint.mjs, which refuses a
//     SECURITY DEFINER routine without SET search_path, a table grant to
//     anon/PUBLIC and a public table created without RLS.
// The lint rules are proved on fixtures here; the secret gate proves itself
// at run time (it must refuse a generated key before it scans).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lintMigration } from '../scripts/ci/migration-security-lint.mjs';

const rules = (sql) => lintMigration(sql).map((f) => f.rule);

test('a SECURITY DEFINER function without SET search_path is refused', () => {
  const sql = `CREATE OR REPLACE FUNCTION public.fn_x(p uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;`;
  assert.deepEqual(rules(sql), ['definer-without-search-path']);
});

test('a pinned definer, before or after its body, passes', () => {
  assert.deepEqual(rules(`CREATE FUNCTION public.a() RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT 1 $$;`), []);
  assert.deepEqual(rules(`CREATE FUNCTION public.b() RETURNS int AS $f$ SELECT 1 $f$ LANGUAGE sql SECURITY DEFINER SET search_path TO public, pg_temp;`), []);
});

test('SECURITY DEFINER and search_path inside a body or a comment do not count', () => {
  const sql = `-- SECURITY DEFINER SET search_path = ''
CREATE FUNCTION public.c() RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT 'SET search_path = x' $$;`;
  assert.deepEqual(rules(sql), ['definer-without-search-path']);
  assert.deepEqual(rules(`CREATE FUNCTION public.d() RETURNS text LANGUAGE sql AS $$ SELECT 'SECURITY DEFINER' $$;`), []);
});

test('ALTER FUNCTION ... SECURITY DEFINER must pin its path in the same statement', () => {
  assert.deepEqual(rules('ALTER FUNCTION public.e(uuid) SECURITY DEFINER;'), ['definer-without-search-path']);
  assert.deepEqual(rules("ALTER FUNCTION public.e(uuid) SECURITY DEFINER SET search_path = '';"), []);
});

test('a table grant to anon or PUBLIC is refused, in every spelling', () => {
  assert.deepEqual(rules('GRANT SELECT ON public.payouts TO anon;'), ['anon-table-grant']);
  assert.deepEqual(rules('GRANT SELECT, INSERT ON TABLE payouts TO authenticated, anon;'), ['anon-table-grant']);
  assert.deepEqual(rules('GRANT SELECT (id, name) ON public.staff TO "anon";'), ['anon-table-grant']);
  assert.deepEqual(rules('GRANT ALL ON ALL TABLES IN SCHEMA public TO anon;'), ['anon-table-grant']);
  assert.deepEqual(rules('GRANT SELECT ON public.t TO PUBLIC;'), ['anon-table-grant']);
  assert.deepEqual(rules('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO anon;'), ['anon-table-grant']);
});

test('non-table grants and grants to other roles pass', () => {
  assert.deepEqual(rules('GRANT EXECUTE ON FUNCTION public.fn_x(uuid) TO anon;'), []);
  assert.deepEqual(rules('GRANT USAGE ON SCHEMA public TO anon;'), []);
  assert.deepEqual(rules('GRANT USAGE, SELECT ON SEQUENCE public.s TO anon;'), []);
  assert.deepEqual(rules('GRANT SELECT ON public.t TO authenticated, service_role;'), []);
  assert.deepEqual(rules('REVOKE ALL ON public.t FROM anon;'), []);
});

test('a deliberate grant carries its reason; a bare marker is not a reason', () => {
  assert.deepEqual(rules('GRANT SELECT ON public.blind_structures TO anon; -- security-ok: reference data shown on the public lobby'), []);
  assert.deepEqual(rules('-- public-ok: public tournament roster view\nGRANT SELECT ON public.v TO anon;'), []);
  assert.deepEqual(rules('GRANT SELECT ON public.payouts TO anon; -- security-ok:'), ['anon-table-grant']);
});

test('a public table needs RLS enabled in the migration that creates it', () => {
  assert.deepEqual(rules('CREATE TABLE public.t (id uuid primary key);'), ['table-without-rls']);
  assert.deepEqual(rules('CREATE TABLE IF NOT EXISTS t2 (id int);'), ['table-without-rls']);
  assert.deepEqual(rules('CREATE UNLOGGED TABLE public.t3 (id int);'), ['table-without-rls']);
  assert.deepEqual(rules('CREATE TABLE public.t (id int);\nALTER TABLE public.t ENABLE ROW LEVEL SECURITY;'), []);
  assert.deepEqual(rules('CREATE TABLE "public"."T4" (id int);\nALTER TABLE ONLY public."T4" ENABLE ROW LEVEL SECURITY;'), []);
  assert.deepEqual(rules('CREATE TEMP TABLE scratch (id int);'), []);
  assert.deepEqual(rules('CREATE TABLE smarter_private.ledger (id int);'), []);
});

test('statements inside a DO block are checked; function bodies are not', () => {
  assert.deepEqual(rules("DO $$ BEGIN GRANT SELECT ON public.x TO anon; END $$;"), ['anon-table-grant']);
  assert.deepEqual(rules("CREATE FUNCTION public.f() RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN CREATE TABLE public.y (id int); END $$;"), []);
});

test('findings name the line of the statement', () => {
  const [f] = lintMigration('BEGIN;\n\n-- note\nGRANT SELECT ON public.t TO anon;\nCOMMIT;');
  assert.equal(f.line, 4);
});

test('the secret gate is wired into the required gate, pinned and checksum-verified', () => {
  const gate = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  assert.match(gate, /CHECK 31a[\s\S]*?bash scripts\/ci\/gitleaks-pr-scan\.sh "\$PR_BASE_SHA" "\$PR_HEAD_SHA"/);
  assert.match(gate, /CHECK 31b[\s\S]*?node scripts\/ci\/migration-security-lint\.mjs/);
  // Both steps live in the required Pre-Deploy Safety Checks job.
  const job = gate.slice(gate.indexOf('name: Pre-Deploy Safety Checks'));
  const nextJob = job.slice(1).search(/\n  [a-z][\w-]*:\n    name:/);
  const body = nextJob < 0 ? job : job.slice(0, nextJob + 1);
  assert.ok(body.includes('CHECK 31a') && body.includes('CHECK 31b'));

  const script = readFileSync(new URL('../scripts/ci/gitleaks-pr-scan.sh', import.meta.url), 'utf8');
  assert.match(script, /^GITLEAKS_VERSION="8\.\d+\.\d+"$/m);
  assert.match(script, /^GITLEAKS_SHA256="[0-9a-f]{64}"$/m);
  assert.match(script, /sha256sum -c --status/);
  assert.match(script, /SELF-TEST FAILED/);
  assert.match(script, /--redact/);

  const config = readFileSync(new URL('../.gitleaks.toml', import.meta.url), 'utf8');
  assert.match(config, /\[extend\]\s*\nuseDefault = true/);
  // Allowances may narrow findings; they may never switch a rule off.
  assert.doesNotMatch(config, /disabledRules|^\s*\[\[rules\]\]/m);
});
