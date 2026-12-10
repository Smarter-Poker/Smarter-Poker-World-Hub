#!/usr/bin/env node
// Plans and verifies the Poker Academy voice recordings in Supabase Storage.
// Needs no secrets: it asks the public bucket (HEAD on each public URL).
//
//   node scripts/academy-voice/planNarration.mjs --out plan [--max-shards 12]
//        Lists every recording the manifests name that is not in the bucket
//        yet, splits them into balanced shards (plan/shard-<i>.jsonl, by word
//        count), writes plan/voice.json and plan/summary.json, and, on GitHub
//        Actions, the outputs `shards` (a JSON array for the matrix) and
//        `missing`.
//   node scripts/academy-voice/planNarration.mjs --verify
//        Fails unless every recording answers 200 with an audio/mp4 type.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNarrationCatalog, manifestFiles, staleManifests, uniqueRecordings } from './exportNarrationManifest.mjs';
import { NARRATION_BASE, VOICE, narrationAudioUrl } from '../../src/lib/academy/narrationScript.mjs';

// About ten minutes of rendering on a four-core runner (measured: one worker
// per core renders 1.2 to 1.5 times real time, at about 2.9 words a second).
export const WORDS_PER_SHARD = 9000;
export const MAX_SHARDS = 12;

/** Balanced shards: longest recordings first, each to the lightest shard. */
export function shardRecordings(recordings, maxShards = MAX_SHARDS, wordsPerShard = WORDS_PER_SHARD) {
  if (!recordings.length) return [];
  const words = recordings.reduce((sum, item) => sum + item.words, 0);
  const count = Math.max(1, Math.min(maxShards, recordings.length, Math.ceil(words / wordsPerShard)));
  const shards = Array.from({ length: count }, () => ({ words: 0, items: [] }));
  for (const item of [...recordings].sort((a, b) => b.words - a.words || a.hash.localeCompare(b.hash))) {
    const lightest = shards.reduce((best, shard) => (shard.words < best.words ? shard : best));
    lightest.items.push(item);
    lightest.words += item.words;
  }
  return shards;
}

async function head(url, attempts = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (response.status === 200 || response.status === 400 || response.status === 404) {
        return { status: response.status, type: response.headers.get('content-type') || '', cache: response.headers.get('cache-control') || '' };
      }
      if (attempt >= attempts) return { status: response.status, type: '', cache: '' };
    } catch (error) {
      if (attempt >= attempts) return { status: 0, type: '', cache: '', error: String(error) };
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  }
}

/** HEAD every recording's public URL, 32 at a time. */
export async function probeRecordings(recordings, base = NARRATION_BASE, concurrency = 32) {
  const results = new Array(recordings.length);
  let next = 0;
  async function worker() {
    while (next < recordings.length) {
      const index = next++;
      const item = recordings[index];
      results[index] = { ...item, url: narrationAudioUrl(base, item.lang, item.hash), ...(await head(narrationAudioUrl(base, item.lang, item.hash))) };
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, recordings.length) }, worker));
  return results;
}

const present = (probe) => probe.status === 200 && /^audio\/mp4\b/.test(probe.type);

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const option = (name, fallback) => { const at = args.indexOf(name); return at === -1 ? fallback : args[at + 1]; };
  const entries = await buildNarrationCatalog();
  const stale = staleManifests(manifestFiles(entries));
  if (stale.length) {
    console.error('Academy voice manifests are out of date (' + stale.join(', ') + '). Run node scripts/academy-voice/exportNarrationManifest.mjs');
    process.exit(1);
  }
  const recordings = uniqueRecordings(entries);
  const probes = await probeRecordings(recordings);
  const missing = probes.filter((probe) => !present(probe));
  const unreachable = probes.filter((probe) => probe.status === 0 || probe.status >= 500);

  if (args.includes('--verify')) {
    const sample = probes.find(present);
    console.log(`${recordings.length - missing.length} of ${recordings.length} recordings are published.` +
      (sample ? ` Example: ${sample.url} (${sample.type}; ${sample.cache}).` : ''));
    if (missing.length) {
      for (const probe of missing.slice(0, 20)) console.error(`missing ${probe.lang}/${probe.hash}.m4a: HTTP ${probe.status} ${probe.type}`);
      process.exit(1);
    }
  } else {
    if (unreachable.length) {
      console.error(`${unreachable.length} recordings could not be checked (HTTP ${unreachable[0].status}); refusing to plan from an unreachable bucket.`);
      process.exit(1);
    }
    const out = option('--out', 'academy-voice-plan');
    const maxShards = Number(option('--max-shards', MAX_SHARDS));
    fs.mkdirSync(out, { recursive: true });
    for (const name of fs.readdirSync(out)) if (/^shard-\d+\.jsonl$/.test(name)) fs.rmSync(path.join(out, name));
    const shards = shardRecordings(missing.map(({ hash, lang, text, words }) => ({ hash, lang, text, words })), maxShards);
    shards.forEach((shard, index) => {
      fs.writeFileSync(path.join(out, `shard-${index}.jsonl`), shard.items.map((item) => JSON.stringify(item)).join('\n') + '\n');
    });
    fs.writeFileSync(path.join(out, 'voice.json'), JSON.stringify(VOICE) + '\n');
    const summary = {
      recordings: recordings.length, missing: missing.length,
      missingWords: missing.reduce((sum, item) => sum + item.words, 0),
      shards: shards.map((shard) => ({ files: shard.items.length, words: shard.words })),
    };
    fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1) + '\n');
    console.log(JSON.stringify(summary));
    setOutput('shards', JSON.stringify(shards.map((_, index) => index)));
    setOutput('missing', String(missing.length));
  }
}
