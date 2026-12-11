#!/usr/bin/env node
/**
 * Upload all 156 Poker Academy clip assets from public/academy/clips/
 * to Supabase Storage (bucket: academy-clips) for CDN offload.
 *
 * Reads SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY
 * from process.env. Never hardcodes credentials.
 *
 * Usage:
 *   node scripts/upload-academy-clips-to-storage.mjs --dry-run
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/upload-academy-clips-to-storage.mjs
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_BUCKET = 'academy-clips';
export const CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const MIME_TYPES = Object.freeze({
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt',
  '.webp': 'image/webp',
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CLIPS_DIR = path.join(ROOT, 'public', 'academy', 'clips');
const CONCURRENCY = 4;

export function resolveMimeType(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  return MIME_TYPES[ext] || null;
}

export async function collectClipFiles(clipsDir = DEFAULT_CLIPS_DIR) {
  const entries = await readdir(clipsDir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const contentType = resolveMimeType(entry.name);
    if (!contentType) {
      throw new Error(`Unsupported clip asset extension: ${entry.name}`);
    }
    const fullPath = path.join(clipsDir, entry.name);
    const info = await stat(fullPath);
    files.push({
      name: entry.name,
      fullPath,
      contentType,
      bytes: info.size,
    });
  }
  files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return files;
}

async function uploadOne({ supabaseUrl, serviceRoleKey, bucket, file, fetchFn }) {
  const body = await readFile(file.fullPath);
  const objectUrl = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(file.name)}`;
  const res = await fetchFn(objectUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      'Content-Type': file.contentType,
      'Cache-Control': CACHE_CONTROL,
      'x-upsert': 'true',
    },
    body,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Upload failed for ${file.name} (${res.status}): ${detail.slice(0, 200)}`);
  }
  return { name: file.name, contentType: file.contentType, bytes: file.bytes };
}

export async function uploadAcademyClips({
  clipsDir = DEFAULT_CLIPS_DIR,
  bucket = DEFAULT_BUCKET,
  dryRun = false,
  env = process.env,
  fetchFn = globalThis.fetch,
  log = console.log,
} = {}) {
  const files = await collectClipFiles(clipsDir);
  if (files.length === 0) {
    throw new Error(`No clip files found in ${clipsDir}`);
  }

  const supabaseUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (dryRun) {
    let totalBytes = 0;
    const byMime = { 'video/mp4': 0, 'text/vtt': 0, 'image/webp': 0 };
    for (const file of files) {
      totalBytes += file.bytes;
      byMime[file.contentType] = (byMime[file.contentType] || 0) + 1;
    }
    log(
      `[dry-run] Ready to upload ${files.length} files (${totalBytes} bytes) to bucket "${bucket}" ` +
        `with Cache-Control "${CACHE_CONTROL}" ` +
        `(mp4=${byMime['video/mp4']}, vtt=${byMime['text/vtt']}, webp=${byMime['image/webp']})`
    );
    return { dryRun: true, bucket, count: files.length, totalBytes, byMime, cacheControl: CACHE_CONTROL };
  }

  if (!supabaseUrl) {
    throw new Error('SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) is required in process.env');
  }
  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required in process.env');
  }
  if (typeof fetchFn !== 'function') {
    throw new Error('Global fetch is required to upload clips');
  }

  let uploaded = 0;
  let totalBytes = 0;
  for (let i = 0; i < files.length; i += CONCURRENCY) {
    const batch = files.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((file) => uploadOne({ supabaseUrl, serviceRoleKey, bucket, file, fetchFn }))
    );
    for (const item of results) {
      uploaded += 1;
      totalBytes += item.bytes;
    }
    log(`[upload] ${uploaded}/${files.length} files uploaded to ${bucket}`);
  }

  return { dryRun: false, bucket, count: uploaded, totalBytes, cacheControl: CACHE_CONTROL };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  uploadAcademyClips({ dryRun }).catch((error) => {
    console.error(`[upload-academy-clips] ${error?.message || error}`);
    process.exitCode = 1;
  });
}
