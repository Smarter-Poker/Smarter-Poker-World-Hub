// The copy of the schema that pull requests are checked against goes stale the moment
// production changes, and every check stays green. A scheduled run compares the app with
// the live database itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { goneFromLive, liveTables, report } from '../scripts/ci/the-app-matches-the-live-schema.mjs';
import { reasons } from '../scripts/ci/hub-live-reason.mjs';

const definitions = Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`t${i}`, { properties: { id: {}, name: {} } }]));

test('a table or column production dropped is named, and a new one is not a problem', () => {
  const live = liveTables({ definitions });
  const manifest = { tables: { t1: { columns: ['id', 'name'] }, t2: { columns: ['id', 'old_name'] }, retired: { columns: ['id'] } } };
  assert.deepEqual(goneFromLive(manifest, live), ['t2: old_name', 'retired: the whole table']);
  assert.match(reasons(report(['t2: old_name'], [{ file: 'pages/x.js', line: 3, key: 't2.old_name' }])), /t2: old_name[\s\S]*pages\/x\.js:3 \(schema\): t2\.old_name does not exist in production/);
});

test('a schema that could not be read is never a match', () => {
  for (const nothing of [null, {}, { definitions: {} }, { message: 'Invalid API key' }]) assert.throws(() => liveTables(nothing), /could not be read/);
});

test('it runs on a schedule and raises its own alert', () => {
  const flow = readFileSync('.github/workflows/hub-live-check.yml', 'utf8');
  assert.match(flow, /run: node scripts\/ci\/the-app-matches-the-live-schema\.mjs/);
  assert.match(flow, /--label live-schema/);
});
