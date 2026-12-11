#!/usr/bin/env node
// Removes Poker Academy voice recordings that no published manifest names any
// more. A re-recording (a new voice, pace or script) re-addresses every page,
// so the previous recordings stay in the academy-voice bucket forever unless
// something removes them: after the 2026-12-10 pacing change that was 2,497
// files, about half the bucket.
//
// A recording is removed only when ALL of these hold:
//   - no manifest in public/academy/voice/*.json names it (the files this
//     checkout publishes, read from disk, never from a branch's plan);
//   - it is older than MIN_AGE_DAYS. Browsers keep a voice manifest for up to
//     37 days (the pre-2026-12-10 rule was 30 days plus 7 stale), so a learner
//     can still be pointed at a superseded recording for that long;
//   - the manifests name at least MIN_REFERENCED recordings, so a broken or
//     empty checkout can never read as "everything is unused".
// Chapters already saved for offline use are unaffected: their audio lives in
// the browser's own cache, not in the bucket.
//
// Dry run by default. In CI it runs with --apply only on main
// (.github/workflows/academy-voice.yml), with NEXT_PUBLIC_SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY from the repository secrets.
//
//   node scripts/academy-voice/pruneNarration.mjs [--apply]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUCKET } from './uploadNarration.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MANIFEST_DIR = path.join(ROOT, 'public/academy/voice');
export const MIN_AGE_DAYS = 45;
export const MIN_REFERENCED = 1000;
const FILE = /^(en|es)\/[0-9a-f]{64}\.m4a$/;
const HASH = /^[0-9a-f]{64}$/;

/** Every storage path ("en/<hash>.m4a") the published manifests name. */
export function referencedRecordings(dir = MANIFEST_DIR) {
  const referenced = new Set();
  const walk = (node) => {
    for (const [key, value] of Object.entries(node)) {
      if ((key === 'en' || key === 'es') && typeof value === 'string' && HASH.test(value)) referenced.add(key + '/' + value + '.m4a');
      else if (value && typeof value === 'object') walk(value);
    }
  };
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()) {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    walk(manifest.lessons || {});
    walk(manifest.phrases || {});
  }
  return referenced;
}

/** The objects to remove: unreferenced, well-formed and older than the cut-off. */
export function prunable(objects, referenced, now = Date.now(), minAgeDays = MIN_AGE_DAYS) {
  if (referenced.size < MIN_REFERENCED) {
    throw new Error('Refusing to prune: the manifests name only ' + referenced.size + ' recordings (expected at least ' + MIN_REFERENCED + ')');
  }
  const cutoff = now - minAgeDays * 24 * 60 * 60 * 1000;
  return objects.filter((object) => FILE.test(object.name) && !referenced.has(object.name) &&
    Number.isFinite(Date.parse(object.created_at)) && Date.parse(object.created_at) < cutoff);
}

async function listAll(storage) {
  const objects = [];
  for (const lang of ['en', 'es']) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.from(BUCKET).list(lang, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw new Error('Could not list ' + BUCKET + '/' + lang + ': ' + error.message);
      for (const item of data) objects.push({ name: lang + '/' + item.name, created_at: item.created_at });
      if (data.length < 1000) break;
    }
  }
  return objects;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  const { createClient } = await import('@supabase/supabase-js');
  const { storage } = createClient(url, key, { auth: { persistSession: false } });
  const referenced = referencedRecordings();
  const objects = await listAll(storage);
  const doomed = prunable(objects, referenced);
  const present = new Set(objects.map((object) => object.name));
  const missing = [...referenced].filter((name) => !present.has(name)).length;
  console.log(JSON.stringify({ bucketObjects: objects.length, referenced: referenced.size, referencedMissing: missing, prunable: doomed.length, apply }));
  if (missing) throw new Error('Refusing to prune while ' + missing + ' referenced recordings are missing from the bucket');
  if (!apply || !doomed.length) return;
  for (let i = 0; i < doomed.length; i += 100) {
    const batch = doomed.slice(i, i + 100).map((object) => object.name);
    const { error } = await storage.from(BUCKET).remove(batch);
    if (error) throw new Error('Could not remove recordings: ' + error.message);
  }
  console.log('Removed ' + doomed.length + ' superseded recordings older than ' + MIN_AGE_DAYS + ' days.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message || error); process.exit(1); });
}
