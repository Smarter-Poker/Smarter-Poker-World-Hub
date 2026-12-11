/**
 * THE RECORDED ACADEMY VOICE IS REACHABLE IN PRODUCTION
 * ===========================================================================
 * Part of the nightly live check (.github/workflows/academy-nightly-live-check.yml,
 * scripts/ci/academy-nightly-live.mjs). It needs no sign-in, so it runs even
 * before the isolated test learner exists.
 *
 * For every voice manifest the site loads (public/academy/voice/<group>.json
 * and phrases.json, read from production exactly as a browser reads them) it
 * builds the audio URL the site would request for a sample of pages, with the
 * site's own URL builders (pageVoiceUrl, phraseVoiceUrl), and asks the
 * Supabase CDN for each one. A recording passes only when it answers 200 (or
 * 206 to a one-byte range), with an audio content type and a total size of at
 * least MIN_VOICE_BYTES (the smallest real recording is about 4.5 KB).
 *
 * The outcome of each file is one of:
 *   ok         reachable, audio, non-trivial size
 *   missing    the CDN says it does not exist (400/404): the recording is gone
 *   wrong-type answered, but not with an audio content type
 *   too-small  answered, but the file is truncated or empty
 *   unknown    no answer we can read (network error, 5xx, 429): we could not
 *              tell, which is never reported as a pass
 * ===========================================================================
 */

import { VOICE_GROUPS, validVoiceManifest, pageVoiceUrl } from '../../src/lib/academy/lessonVoice.mjs';
import { validPhraseManifest, phraseVoiceUrl } from '../../src/lib/academy/phraseVoice.mjs';
import { lessonIdForAuthoredKey } from '../../src/content/academy/activities/authoredKey.mjs';

export const SITE_ORIGIN = 'https://smarter.poker';
export const MIN_VOICE_BYTES = 2048;
export const SAMPLES_PER_MANIFEST = 8;
export const VOICE_MANIFESTS = Object.freeze([...VOICE_GROUPS, 'phrases']);

/** A small deterministic generator, so a night's sample is reproducible from its seed. */
function seeded(seed) {
  let x = 2166136261;
  for (const ch of String(seed)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every [label, url] the site would request from one manifest, in a stable order. */
export function voiceRequestsFromManifest(group, manifest) {
  const out = [];
  if (group === 'phrases') {
    if (!validPhraseManifest(manifest)) return null;
    for (const key of Object.keys(manifest.phrases).sort()) {
      for (const lang of Object.keys(manifest.phrases[key] || {}).sort()) {
        const url = phraseVoiceUrl(manifest, key, lang);
        if (url) out.push({ label: `${key} (${lang})`, url });
      }
    }
    return out;
  }
  if (!validVoiceManifest(manifest, group)) return null;
  for (const key of Object.keys(manifest.lessons).sort()) {
    const lessonId = lessonIdForAuthoredKey(key);
    if (!lessonId) continue;
    const pages = manifest.lessons[key] || {};
    for (const index of Object.keys(pages).sort((a, b) => Number(a) - Number(b))) {
      for (const lang of Object.keys(pages[index] || {}).sort()) {
        const url = pageVoiceUrl(manifest, lessonId, index, lang);
        if (url) out.push({ label: `${key} page ${index} (${lang})`, url });
      }
    }
  }
  return out;
}

/** The first and last request plus a seeded random sample, `count` in all (fewer when the list is short). */
export function sampleVoiceRequests(requests, count = SAMPLES_PER_MANIFEST, seed = 'academy') {
  if (requests.length <= count) return [...requests];
  const picked = new Set([0, requests.length - 1]);
  const rand = seeded(seed);
  while (picked.size < count) picked.add(Math.floor(rand() * requests.length));
  return [...picked].sort((a, b) => a - b).map((i) => requests[i]);
}

function totalFromContentRange(value) {
  const m = /\/(\d+)\s*$/.exec(String(value || ''));
  return m ? Number(m[1]) : NaN;
}

/** Classifies one audio URL. Never throws. */
export async function probeVoiceFile(url, fetchImpl = fetch, { timeoutMs = 20000 } = {}) {
  const attempt = async (init) => {
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
    return await fetchImpl(url, { ...init, redirect: 'follow', signal });
  };
  let response;
  let size;
  try {
    response = await attempt({ method: 'HEAD' });
    size = Number(response.headers.get('content-length'));
    if (response.status === 405 || response.status === 501 || (response.ok && !Number.isFinite(size))) {
      // Some CDNs refuse HEAD or omit the length; ask for one byte instead.
      response = await attempt({ method: 'GET', headers: { Range: 'bytes=0-0' } });
      size = response.status === 206 ? totalFromContentRange(response.headers.get('content-range')) : Number(response.headers.get('content-length'));
      try { await response.body?.cancel?.(); } catch { /* the body is not needed */ }
    }
  } catch (error) {
    return { url, outcome: 'unknown', detail: `no answer (${error?.name || 'error'})` };
  }
  const status = response.status;
  if (status === 400 || status === 404 || status === 410) return { url, outcome: 'missing', status, detail: `HTTP ${status}` };
  if (status !== 200 && status !== 206) return { url, outcome: 'unknown', status, detail: `HTTP ${status}` };
  const type = String(response.headers.get('content-type') || '').toLowerCase();
  if (!type.startsWith('audio/')) return { url, outcome: 'wrong-type', status, detail: `content type ${type || 'none'}` };
  if (!Number.isFinite(size) || size < MIN_VOICE_BYTES) {
    return { url, outcome: Number.isFinite(size) ? 'too-small' : 'unknown', status, detail: Number.isFinite(size) ? `${size} bytes` : 'no size reported' };
  }
  return { url, outcome: 'ok', status, type, bytes: size };
}

/**
 * Checks every manifest and a sample of its recordings. Returns
 * { status: 'passed' | 'failed' | 'unknown', manifests: [...], problems: [...] }.
 * 'failed' means a recording or manifest is definitely broken; 'unknown'
 * means something could not be read and nothing was definitely broken.
 */
export async function checkLiveVoice({ fetchImpl = fetch, origin = SITE_ORIGIN, seed = new Date().toISOString().slice(0, 10), samples = SAMPLES_PER_MANIFEST } = {}) {
  const manifests = [];
  const problems = [];
  for (const group of VOICE_MANIFESTS) {
    const manifestUrl = `${origin}/academy/voice/${group}.json`;
    let data = null;
    let manifestProblem = null;
    try {
      const response = await fetchImpl(manifestUrl, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (response.status === 404) manifestProblem = { outcome: 'missing', detail: 'HTTP 404' };
      else if (!response.ok) manifestProblem = { outcome: 'unknown', detail: `HTTP ${response.status}` };
      else {
        try { data = await response.json(); } catch { manifestProblem = { outcome: 'invalid', detail: 'not JSON' }; }
      }
    } catch (error) {
      manifestProblem = { outcome: 'unknown', detail: `no answer (${error?.name || 'error'})` };
    }
    const requests = manifestProblem ? null : voiceRequestsFromManifest(group, data);
    if (!manifestProblem && !requests) manifestProblem = { outcome: 'invalid', detail: 'not the voice manifest contract' };
    if (!manifestProblem && requests.length === 0) manifestProblem = { outcome: 'invalid', detail: 'lists no recordings' };
    if (manifestProblem) {
      problems.push({ kind: 'manifest', group, url: manifestUrl, ...manifestProblem });
      manifests.push({ group, url: manifestUrl, ...manifestProblem, checked: 0 });
      continue;
    }
    const sample = sampleVoiceRequests(requests, samples, `${seed}:${group}`);
    const results = [];
    for (const request of sample) {
      const result = await probeVoiceFile(request.url, fetchImpl);
      results.push({ ...result, label: request.label });
      if (result.outcome !== 'ok') problems.push({ kind: 'recording', group, label: request.label, ...result });
    }
    manifests.push({ group, url: manifestUrl, recordings: requests.length, checked: results.length, ok: results.filter((r) => r.outcome === 'ok').length });
  }
  const definite = problems.filter((p) => p.outcome !== 'unknown');
  const status = definite.length ? 'failed' : problems.length ? 'unknown' : 'passed';
  return { status, manifests, problems };
}
