#!/usr/bin/env node
/**
 * MAY WORLD HUB GO BACK TO THIS RELEASE? (2026-12-25; docs/runbooks/10-undo-world-hub.md)
 *
 *   node scripts/release/check-world-hub-undo.mjs <full sha>
 *   node scripts/release/check-world-hub-undo.mjs <full sha> --record "<who>" "<why>"
 *
 * Vercel keeps earlier production deployments and can serve one again at once.
 * The database does not go back with them. This reads the older release from git
 * and asks the live database whether it can still answer it. Read-only: it
 * never touches Vercel. --record writes who went back and why, once it is done.
 *
 *   GO       nothing it calls was taken away since it was released, and its terms
 *            route accepts the terms the published Club Arena client sends. A name
 *            the database already lacked back then (an old name kept as a fallback)
 *            is not counted: no migration since that release drops or renames it
 *   NO-GO    with what is missing (exit 1)
 *   UNKNOWN  something could not be read; treat it as NO-GO (exit 2)
 *
 * The database is read through the ops Mac's own helper (OPS_DB overrides it).
 */
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPublishedClient } from '../../src/lib/playerCheck.mjs';

const SHA = /^[0-9a-f]{40}$/;
const TERMS_ROUTE = 'pages/api/club-arena/accept-tos.js';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

/** Every database function and table named in a release's source. */
export function namesIn(source) {
  const all = (pattern) => [...new Set([...source.matchAll(pattern)].map((m) => m[1]))].sort();
  return {
    rpcs: all(/\.rpc\(\s*['"`]([a-z_][a-z0-9_]{2,62})['"`]/g),
    tables: all(/(?<!storage\s*)\.from\(\s*['"`]([a-z_][a-z0-9_]{2,62})['"`]/g),
  };
}

/** Lines that are only a comment say nothing about what a release calls. */
export const withoutComments = (source) => source.split('\n').filter((line) => !/^\s*(\/\/|\/?\*)/.test(line)).join('\n');

/** A route that keeps its own list accepts only that list (removed 2026-12-24). */
export function termsRouteAccepts(source, revision) {
  const own = [...source.matchAll(/['"`](\d{4}-\d{2}-\d{2}-[0-9a-f]{16})['"`]/g)].map((m) => m[1]);
  return own.length === 0 || own.includes(revision);
}

export function verdict({ older, missing, termsAccepted, revision }) {
  if (older.rpcs.length < 50) return { answer: 'UNKNOWN', problems: ['the release could not be read'] };
  const problems = [...missing];
  if (!termsAccepted) problems.push(`its terms route refuses ${revision}, which the published client sends: nobody new could enter Club Arena`);
  return { answer: problems.length ? 'NO-GO' : 'GO', problems };
}

function database(sql, values = {}) {
  const helper = process.env.OPS_DB || join(homedir(), '.smarter-poker/ops/db.sh');
  const args = Object.entries(values).flatMap(([k, v]) => ['-v', `${k}=${v}`]);
  return execFileSync(helper, ['-v', 'ON_ERROR_STOP=1', ...args, '-f', '-'], { input: sql, encoding: 'utf8', timeout: 30_000 }).trim();
}

function release(sha) {
  // -A1 keeps a name written on the line after `.rpc(`.
  return namesIn(withoutComments(git('grep', '-hE', '-A1', '\\.(rpc|from)\\(', sha, '--', 'pages', 'src', 'app')));
}

async function main([sha, record, by, why]) {
  if (!SHA.test(sha || '')) throw new Error('give one full lowercase SHA');
  if (record === '--record') {
    if (!by || by.length < 3 || !why || why.length < 10) throw new Error('--record needs who and why');
    const id = database(`SELECT public.fn_record_operational_alert('worldhub.undo', 'undo:' || :'sha' || ':' || extract(epoch FROM now())::bigint,
      'WorldHubUndone', 'info', 'info', jsonb_build_object('target_task_id', '01a09b86-5ba8-7290-8657-1041f13dd3ca',
      'restored_sha', :'sha', 'undone_by', :'by', 'reason', :'why', 'summary', 'World Hub was put back on ' || left(:'sha', 10) || ' by ' || :'by' || ': ' || :'why'));`,
      { sha, by, why });
    console.log(`recorded as Production Alerts row ${id}`);
    return;
  }
  git('merge-base', '--is-ancestor', sha, 'origin/main');
  const older = release(sha);
  // An hour of slack: a migration can install just before the release that needs it.
  const since = new Date(Date.parse(git('show', '-s', '--format=%cI', sha).trim()) - 3_600_000)
    .toISOString().replace(/\D/g, '').slice(0, 14);
  const missing = database(
    `WITH gone AS (
       SELECT 'function' AS kind, n FROM jsonb_array_elements_text(:'rpcs'::jsonb) n
        WHERE NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = n)
       UNION ALL SELECT 'table', n FROM jsonb_array_elements_text(:'tables'::jsonb) n WHERE to_regclass(format('public.%I', n)) IS NULL),
     lately AS MATERIALIZED (SELECT array_to_string(statements, ' ') AS sql FROM supabase_migrations.schema_migrations WHERE version >= :'since')
     SELECT kind || ' ' || n FROM gone WHERE EXISTS (SELECT 1 FROM lately WHERE lately.sql ~* ('\\m(drop|alter)\\s+\\w+[^;]*\\m' || n || '\\M'));`,
    { rpcs: JSON.stringify(older.rpcs), tables: JSON.stringify(older.tables), since }
  ).split('\n').filter(Boolean);
  const { terms_revision: revision } = await readPublishedClient();
  const termsAccepted = termsRouteAccepts(git('show', `${sha}:${TERMS_ROUTE}`), revision);
  const { answer, problems } = verdict({ older, missing, termsAccepted, revision });
  console.log(`${answer}: World Hub ${sha.slice(0, 10)} calls ${older.rpcs.length} functions and ${older.tables.length} tables; terms ${revision} ${termsAccepted ? 'accepted' : 'refused'}`);
  for (const problem of problems) console.log(`  - ${problem}`);
  if (answer === 'GO') console.log('Next: docs/runbooks/10-undo-world-hub.md, step 3.');
  process.exitCode = { GO: 0, 'NO-GO': 1, UNKNOWN: 2 }[answer];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`UNKNOWN: ${String(error.message).split('\n')[0]}. Treat it as NO-GO.`);
    process.exitCode = 2;
  });
}
