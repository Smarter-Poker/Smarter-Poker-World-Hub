#!/usr/bin/env node
/**
 * Does the app still match the LIVE database? The pull request check compares the code
 * with world-hub-schema-manifest.json, a copy. A column renamed or dropped in
 * production leaves that copy, and every green check, behind: reports, saved articles
 * and follows asked for columns that did not exist and all of it passed (2026-12-26).
 * This reads the live tables and columns the API serves, names what the copy still
 * lists and production no longer has, and runs the same check against production.
 *
 *   node scripts/ci/the-app-matches-the-live-schema.mjs <absolute report file>
 *
 * Read only. A schema that cannot be read is a failure, never a match.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkWorldHubSchemaContract, DEFAULT_MANIFEST_PATH, generateManifest } from './check-world-hub-schema-contract.mjs';
import { registerCopyProblem } from './browser-writable-tables.mjs';

const REST = 'https://kuklfnapbkmacvwxktbh.supabase.co/rest/v1/';

/** { table: [columns] } from the API's own description of itself. */
export function liveTables(openapi) {
  const tables = Object.fromEntries(Object.entries(openapi?.definitions || {}).map(([name, def]) => [name, Object.keys(def?.properties || {})]));
  assert.ok(Object.keys(tables).length > 500, `the live schema could not be read (${Object.keys(tables).length} tables)`);
  return tables;
}

/** What the copy lists and production no longer has. New tables and columns are not a problem. */
export function goneFromLive(manifest, live) {
  return Object.entries(manifest.tables).flatMap(([table, { columns }]) => {
    if (!live[table]) return [`${table}: the whole table`];
    const missing = columns.filter((column) => !live[table].includes(column));
    return missing.length ? [`${table}: ${missing.join(', ')}`] : [];
  });
}

const failed = (title, message) => ({ title, tests: [{ projectName: 'schema', results: [{ status: 'failed', error: { message } }] }] });

export const copyReport = (problem) => failed('The Copy Of The Browser-Writable Table List', problem);

export function report(gone, violations, copyProblem = null) {
  return { suites: [{ specs: [
    ...(copyProblem ? [copyReport(copyProblem)] : []),
    ...gone.map((line) => failed('The Copy Of The Schema Is Out Of Date', line)),
    ...violations.map((v) => failed(`${v.file}:${v.line}`, `${v.key} does not exist in production`)),
  ] }] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2];
  assert.ok(out && path.isAbsolute(out), 'an absolute report file is needed');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert.ok(key?.trim(), 'SUPABASE_SERVICE_ROLE_KEY is required');
  const response = await fetch(REST, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/openapi+json' }, signal: AbortSignal.timeout(60_000) });
  assert.ok(response.ok, `the live schema could not be read (HTTP ${response.status})`);
  const live = liveTables(await response.json());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-schema-'));
  const liveSchemaPath = path.join(dir, 'live.json');
  const manifestPath = path.join(dir, 'manifest.json');
  fs.writeFileSync(liveSchemaPath, JSON.stringify(live));
  const gone = goneFromLive(JSON.parse(fs.readFileSync(DEFAULT_MANIFEST_PATH, 'utf8')), live);
  generateManifest({ liveSchemaPath, outPath: manifestPath });
  const { violations, scannedFiles } = checkWorldHubSchemaContract({ manifestPath, strictManifest: true });
  assert.ok(scannedFiles > 1000, `only ${scannedFiles} files were read`);
  const copyProblem = await registerCopyProblem(fs.readFileSync(new URL('./browser-writable-tables.json', import.meta.url), 'utf8'));
  fs.writeFileSync(out, JSON.stringify(report(gone, violations, copyProblem), null, 2));
  if (copyProblem) console.log(copyProblem);
  for (const line of gone) console.log(`Gone from production: ${line}`);
  for (const v of violations) console.log(`${v.file}:${v.line} ${v.key}`);
  console.log(`${Object.keys(live).length} live tables, ${scannedFiles} files read, ${gone.length} out of date, ${violations.length} mismatches.`);
  if (gone.length || violations.length || copyProblem) process.exitCode = 1;
}
