#!/usr/bin/env node
// Uploads rendered Poker Academy narration (<dir>/<lang>/<hash>.m4a, from
// renderNarration.py) to the public Supabase Storage bucket academy-voice.
// Runs only in .github/workflows/academy-voice.yml with the repository
// secrets NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//
// The bucket is created when missing: public read, audio/mp4 only. Files are
// content-addressed and immutable: an existing object is never replaced, and
// each upload carries Cache-Control "public, max-age=31536000, immutable".
//
//   node scripts/academy-voice/uploadNarration.mjs --dir out [--concurrency 8]
//   node scripts/academy-voice/uploadNarration.mjs --dir out --watch out/.done
//        keeps uploading new files while the renderer writes them, every few
//        seconds, and finishes with a last pass once the stop file exists.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const BUCKET = 'academy-voice';
export const BUCKET_OPTIONS = Object.freeze({ public: true, allowedMimeTypes: ['audio/mp4'], fileSizeLimit: '10MB' });
export const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const FILE = /^(en|es)\/[0-9a-f]{64}\.m4a$/;

/** Every rendered file under dir, as storage paths ("en/<hash>.m4a"). */
export function renderedFiles(dir) {
  const files = [];
  for (const lang of ['en', 'es']) {
    const folder = path.join(dir, lang);
    if (!fs.existsSync(folder)) continue;
    for (const name of fs.readdirSync(folder).sort()) {
      const key = lang + '/' + name;
      if (FILE.test(key)) files.push(key);
    }
  }
  return files;
}

async function ensureBucket(storage) {
  const { data, error } = await storage.getBucket(BUCKET);
  if (error && !/not found/i.test(error.message || '')) throw new Error('Could not read bucket ' + BUCKET + ': ' + error.message);
  if (!data) {
    const created = await storage.createBucket(BUCKET, BUCKET_OPTIONS);
    if (created.error && !/already exists/i.test(created.error.message || '')) throw new Error('Could not create bucket: ' + created.error.message);
    console.log('Created public bucket ' + BUCKET + ' (audio/mp4).');
    return;
  }
  const mimes = data.allowed_mime_types || [];
  if (!data.public || mimes.length !== 1 || mimes[0] !== 'audio/mp4') {
    const updated = await storage.updateBucket(BUCKET, BUCKET_OPTIONS);
    if (updated.error) throw new Error('Could not update bucket: ' + updated.error.message);
    console.log('Set bucket ' + BUCKET + ' to public, audio/mp4.');
  }
}

const alreadyThere = (error) => /already exists|duplicate/i.test(error?.message || '') || String(error?.statusCode) === '409';

async function uploadOne(storage, dir, key, attempts = 5) {
  const body = fs.readFileSync(path.join(dir, key));
  for (let attempt = 1; ; attempt++) {
    const { error } = await storage.from(BUCKET).upload(key, body, {
      contentType: 'audio/mp4', upsert: false, cacheControl: '31536000', headers: { 'cache-control': CACHE_CONTROL },
    });
    if (!error) return 'uploaded';
    if (alreadyThere(error)) return 'existing';
    if (attempt >= attempts) throw new Error(`${key}: ${error.message}`);
    await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const option = (name, fallback) => { const at = args.indexOf(name); return at === -1 ? fallback : args[at + 1]; };
  const dir = option('--dir', 'academy-voice-out');
  const concurrency = Math.max(1, Number(option('--concurrency', 8)));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to upload.');
    process.exit(1);
  }
  const storage = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage;
  await ensureBucket(storage);
  const watch = option('--watch', '');
  const counts = { uploaded: 0, existing: 0 };
  const failures = [];
  const done = new Set();
  async function pass() {
    const files = renderedFiles(dir).filter((file) => !done.has(file));
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, async () => {
      while (next < files.length) {
        const file = files[next++];
        try { counts[await uploadOne(storage, dir, file)] += 1; done.add(file); } catch (error) { failures.push(String(error.message || error)); done.add(file); }
      }
    }));
  }
  if (watch) {
    while (!fs.existsSync(watch)) {
      await pass();
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  }
  await pass();
  console.log(`Uploaded ${counts.uploaded}, already present ${counts.existing}, failed ${failures.length} of ${done.size}.`);
  if (failures.length) { for (const failure of failures.slice(0, 20)) console.error(failure); process.exit(1); }
}
