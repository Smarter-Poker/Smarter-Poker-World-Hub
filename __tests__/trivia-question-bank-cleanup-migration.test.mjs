import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { declaredObjects } from '../scripts/ci/check-migrations-applied.mjs';

const require = createRequire(import.meta.url);
const {
  analyzeMigrationFile,
  checksumSql,
  parseCanonicalMigrationName,
  planMigrationTransactions,
} = require('../scripts/lib/sql-transaction-control.js');

const testDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = dirname(testDir);
const MIGRATION_NAME = '20261128173000_trivia_question_bank_accuracy_cleanup.sql';
const MIGRATION_PATH = join(repoRoot, 'supabase', 'migrations', MIGRATION_NAME);
const sql = readFileSync(MIGRATION_PATH, 'utf8');
const executableSql = sql.replace(/--[^\n]*/g, '');

test('trivia question bank cleanup migration satisfies canonical runner and Tier-2 safety template', () => {
  const identity = parseCanonicalMigrationName(MIGRATION_NAME);
  assert.equal(identity.version, '20261128173000');

  const candidate = Object.freeze({
    filePath: MIGRATION_PATH,
    name: MIGRATION_NAME,
    version: identity.version,
    checksum: checksumSql(sql),
    sql,
  });
  const analysis = analyzeMigrationFile(candidate);
  assert.equal(analysis.checkpoints, 1);
  assert.deepEqual(analysis.transactionStatements, ['BEGIN', 'COMMIT']);
  assert.equal(analysis.prohibitedStatements.length, 0);
  assert.equal(
    planMigrationTransactions([candidate]).mode,
    'migration-authored committed checkpoints (ambiguity journal required)',
  );

  // Header metadata template (mirrors 20261128030000_video_chapters_placeholder_cleared.sql)
  assert.match(sql, /^--\s+TIER:\s+2\b/m);
  assert.match(sql, /^--\s+AUTHOR:/m);
  assert.match(sql, /^--\s+AFFECTS:\s+public\.trivia_questions/m);
  assert.match(sql, /^--\s+IRREVERSIBLE:/m);
  assert.match(sql, /^--\s+WHY:/m);
  assert.match(sql, /^--\s+HOW:/m);
  assert.match(sql, /^--\s+PROOF:/m);
  assert.match(sql, /pre-flight failed:/i);
  assert.match(sql, /post-apply assertion failed:/i);
  assert.match(sql, /^--\s+ROLLBACK\b/m);
});

test('migration is strictly Tier-2 data-only (no DDL, no deletes, zero declared schema objects)', () => {
  assert.deepEqual(declaredObjects(sql), { fns: [], tables: [], columns: [] });
  assert.doesNotMatch(executableSql, /\b(CREATE|ALTER|DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(executableSql, /information_schema\.columns/);
  assert.match(executableSql, /information_schema\.views/);
  assert.match(executableSql, /trivia_eligible_questions_serving_v1/);
});

test('migration demotes all broken question classes idempotently with metadata tagging', () => {
  // Active-only guard and demotion columns
  assert.match(executableSql, /WHERE\s+quality_score\s*>=\s*6/i);
  assert.match(executableSql, /quality_score\s*=\s*4/);
  assert.match(executableSql, /daily_date\s*=\s*NULL/i);
  assert.match(
    executableSql,
    /engine_metadata\s*=\s*COALESCE\(q\.engine_metadata,\s*'\{\}'::jsonb\)\s*\|\|\s*jsonb_build_object\(/i,
  );
  assert.match(executableSql, /'demoted_reason'/);
  assert.match(executableSql, /'demoted_at',\s*now\(\)/);

  // Deterministic and grok-3-mini gto_scenarios bans
  assert.match(executableSql, /source\s*=\s*'deterministic'/);
  assert.match(
    executableSql,
    /source\s*=\s*'cron-generate:grok-3-mini'\s+AND\s+category\s*=\s*'gto_scenarios'/,
  );

  // All 5 strategy categories covered
  for (const category of [
    'cash_game_situations',
    'gto_scenarios',
    'gto_theory',
    'icm_chip_ev',
    'mtt_situations',
  ]) {
    assert.ok(executableSql.includes(`'${category}'`), `missing strategy category ${category}`);
  }

  // All 10 strategy defect rules (a through j)
  const requiredPatterns = [
    // (a) impossible preflop seat order
    String.raw`in (the )?(HJ|MP|UTG|EP|LJ)\y`,
    String.raw`\y(CO|BTN|SB)\s+opens`,
    String.raw`in (the )?CO\y`,
    String.raw`in (the )?BTN\y`,
    String.raw`\y(BTN|CO)\s+opens.*\y(HJ|MP|UTG|LJ|EP)\s+calls`,
    String.raw`\yBTN\s+opens.*\yCO\s+calls`,
    String.raw`\yHJ\s+opens.*\y(MP|UTG|EP)\s+calls`,
    String.raw`\ySB\s+opens.*\y(BTN|CO|HJ|MP|UTG|LJ)\s+calls`,
    // (b) impossible IP check-call
    String.raw`BTN\s+(calls|flats|limps|holds).*check-?call`,
    // (c) preflop caller asked about own c-bet
    String.raw`and\s+(you|hero|BTN|BB|SB|CO|HJ|MP|UTG)\s+calls?.*(delayed )?c-?bet`,
    // (d) arbitrary exact solver frequency guesses
    String.raw`solver-optimal.*frequency|what is (the )?gto.*frequency`,
    // (e) raising after a check
    String.raw`checks?[,;.].*bluff-?raise`,
    // (f) contradictory hero hand
    String.raw`holds?\s+[2-9TJQKA][shdc]`,
    'which hand is',
    // (g) river outs hallucination
    String.raw`\yriver\y`,
    String.raw`\y[0-9]+\s+(clean\s+)?outs\y`,
    // (h) unlabeled Stacks: list missing Hero's stack
    'Stacks:',
    String.raw`[0-9]+BB\s+effective`,
    // (i) fake non-standard tournament blinds
    '550/1100',
    '7500/15000',
    // (j) missing closing question mark
    String.raw`question !~ '\?'`,
  ];
  for (const snippet of requiredPatterns) {
    assert.ok(executableSql.includes(snippet), `missing defect pattern: ${snippet}`);
  }
});

test('migration normalizes in-BTN grammar on surviving active rows and enforces post-apply assertions', () => {
  assert.match(
    executableSql,
    /regexp_replace\(question,\s*'\\yin \(\?:the \)\?BTN\\y',\s*'on the Button',\s*'gi'\)/,
  );
  assert.match(
    executableSql,
    /regexp_replace\(explanation,\s*'\\yin \(\?:the \)\?BTN\\y',\s*'on the Button',\s*'gi'\)/,
  );

  // Post-apply assertions: 0 deterministic, 0 grok gto_scenarios, 0 fake 550/1100, 0 in-BTN,
  // all 10 serving categories >= 150 rows.
  assert.match(executableSql, /v_rem_deterministic\s*<>\s*0/);
  assert.match(executableSql, /v_rem_grok_gto\s*<>\s*0/);
  assert.match(executableSql, /v_rem_fake_550\s*<>\s*0/);
  assert.match(executableSql, /v_rem_in_btn\s*<>\s*0/);
  assert.match(executableSql, /v_cat_count\s*<>\s*10/);
  assert.match(executableSql, /v_min_cat_count\s*<\s*150/);
  assert.match(executableSql, /FROM\s+public\.trivia_eligible_questions_serving_v1/i);
});
