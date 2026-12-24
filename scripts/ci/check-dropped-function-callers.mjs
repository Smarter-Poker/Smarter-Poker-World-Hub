#!/usr/bin/env node
/**
 * A migration that drops a function proves nothing still calls it (2026-12-23).
 *
 * 20260513_drop_zombie_functions.sql dropped calculate_session_comps(uuid) as
 * unused. A trigger function still called it. PostgreSQL records no dependency
 * for a call made inside a function body, so the drop succeeded, the file only
 * proved the function was gone, and every Club Commander checkout was rolled
 * back until December.
 *
 * World Hub, Club Commander and Club Arena share one database, so no repository
 * can see every caller: the catalog can. A changed migration that drops a
 * function without creating one of that name must carry a DO block that searches
 * pg_proc.prosrc for the name and RAISEs EXCEPTION. Club Commander's
 * check-sql-migration-laws.mjs (law 6) and Club Arena's plpgsql-check-changed.sh
 * hold the same rule.
 *
 *   node scripts/ci/check-dropped-function-callers.mjs [--base origin/main]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripSqlComments } from './check-world-hub-schema-contract.mjs';
import { DEFAULT_REPO_ROOT, listChangedMigrationFiles } from './check-migration-column-safety.mjs';

const NAME = String.raw`(?:"?[a-z_]\w*"?\s*\.\s*)?"?([a-z_]\w*)"?`;
const DO_BLOCK = /\bDO\s+(\$(?:[a-z_]\w*)?\$)([\s\S]*?)\1/gi;

/** Names of the dropped functions whose callers the migration never asks about. */
export function uncheckedDrops(rawSql) {
  const sql = stripSqlComments(rawSql);
  const created = new Set([...sql.matchAll(new RegExp(String.raw`\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)\s+${NAME}`, 'gi'))].map((m) => m[1].toLowerCase()));
  const asked = [...sql.matchAll(DO_BLOCK)].map((m) => m[2])
    .filter((body) => /\bprosrc\b/i.test(body) && /\bRAISE\s+EXCEPTION\b/i.test(body))
    .join('\n').replace(/\\[mMyY]/g, ' ').toLowerCase();
  const names = new Set();
  for (const drop of sql.matchAll(/\bDROP\s+(?:FUNCTION|PROCEDURE|ROUTINE)\s+(?:IF\s+EXISTS\s+)?([^;]+)/gi)) {
    for (const part of drop[1].replace(/\([^)]*\)/g, '').split(',')) {
      const name = new RegExp(String.raw`^\s*${NAME}`, 'i').exec(part)?.[1]?.toLowerCase();
      if (name && !created.has(name) && !new RegExp(String.raw`(?<!\w)${name}(?!\w)`).test(asked)) names.add(name);
    }
  }
  return [...names];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--base');
  const files = listChangedMigrationFiles(DEFAULT_REPO_ROOT, at > 0 ? process.argv[at + 1] : 'origin/main');
  let failed = 0;
  for (const file of files) {
    for (const name of uncheckedDrops(fs.readFileSync(file, 'utf8'))) {
      failed += 1;
      console.error(`::error file=${path.relative(DEFAULT_REPO_ROOT, file)}::DROP FUNCTION ${name}: after the drop, add a DO block that searches pg_proc.prosrc for ${name} and RAISEs EXCEPTION if any body still calls it.`);
    }
  }
  console.log(`check-dropped-function-callers: ${files.length} migration(s) checked, ${failed} finding(s)`);
  process.exit(failed ? 1 : 0);
}
