import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { MIN_AGE_DAYS, prunable, referencedRecordings } from '../scripts/academy-voice/pruneNarration.mjs';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-02-01T00:00:00Z');
const hash = (n) => n.toString(16).padStart(64, '0');

test('every recording the published manifests name is kept', () => {
  const referenced = referencedRecordings();
  assert.ok(referenced.size >= 2900, 'pages and phrases in both languages: ' + referenced.size);
  for (const name of referenced) assert.match(name, /^(en|es)\/[0-9a-f]{64}\.m4a$/);
  const objects = [...referenced].map((name) => ({ name, created_at: new Date(NOW - 400 * DAY).toISOString() }));
  assert.deepEqual(prunable(objects, referenced, NOW), [], 'a referenced recording is never removed, however old');
});

test('only unreferenced recordings past the browser cache window are removed', () => {
  const referenced = new Set(Array.from({ length: 1000 }, (_, i) => 'en/' + hash(i) + '.m4a'));
  const old = new Date(NOW - (MIN_AGE_DAYS + 1) * DAY).toISOString();
  const young = new Date(NOW - (MIN_AGE_DAYS - 1) * DAY).toISOString();
  const objects = [
    { name: 'en/' + hash(1) + '.m4a', created_at: old },          // still referenced
    { name: 'en/' + hash(5000) + '.m4a', created_at: old },       // superseded and old: removed
    { name: 'es/' + hash(5001) + '.m4a', created_at: old },       // superseded and old: removed
    { name: 'en/' + hash(5002) + '.m4a', created_at: young },     // superseded, a browser may still want it
    { name: 'en/readme.txt', created_at: old },                    // not a recording
    { name: 'en/' + hash(5003) + '.m4a', created_at: 'unknown' }, // undated: kept
  ];
  assert.deepEqual(prunable(objects, referenced, NOW).map((o) => o.name), ['en/' + hash(5000) + '.m4a', 'es/' + hash(5001) + '.m4a']);
  assert.ok(MIN_AGE_DAYS >= 37, 'longer than the 30-day manifest cache plus 7 days stale');
});

test('a broken checkout can never read as everything unused', () => {
  assert.throws(() => prunable([{ name: 'en/' + hash(1) + '.m4a', created_at: '2000-01-01T00:00:00Z' }], new Set(), NOW), /Refusing to prune/);
});

test('the bucket is pruned only from main, after the recordings are verified', () => {
  const workflow = fs.readFileSync('.github/workflows/academy-voice.yml', 'utf8');
  const step = workflow.slice(workflow.indexOf('Remove superseded recordings'));
  assert.ok(workflow.indexOf('HEAD every recording') < workflow.indexOf('Remove superseded recordings'));
  assert.match(step, /if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main'/);
  assert.match(step, /pruneNarration\.mjs --apply/);
});
