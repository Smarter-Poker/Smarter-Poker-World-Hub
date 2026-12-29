#!/usr/bin/env node
// Measures real acoustic [startMs, endMs] sentence timings for every live
// English or Spanish Poker Academy voice recording on Supabase Storage and writes the
// canonical deterministic map to scripts/academy-voice/voiceTimings.json.
//
// Each live recording was rendered by scripts/academy-voice/renderNarration.py:
//   - 0.25 s leading pure silence
//   - each sentence from renderedSentences(text), trimmed near -50 dB
//   - VOICE.pauses[mark] seconds of pure silence after each interior sentence
//   - 0.25 s trailing pure silence
//   - two-pass loudnorm (-16 LUFS) + 48 kHz mono 48 kbps AAC-LC
//
// Because every inter-sentence pause is a real acoustic silence interval, we
// detect silences with ffmpeg silencedetect (-50 dB primary digital-silence
// pass + -38 dB speech-floor pass, plus -34 dB:0.12s fallback when needed) and
// align the N - 1 expected inter-sentence boundaries to the real acoustic
// silences via exact monotonic dynamic programming (Viterbi alignment).
//
//   node scripts/academy-voice/measureLiveVoiceTimings.mjs
//   node scripts/academy-voice/measureLiveVoiceTimings.mjs --limit 25 --dry-run
//   node scripts/academy-voice/measureLiveVoiceTimings.mjs --cache-dir /path/to/cache --out path.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  SPANISH_TIMINGS_FILE,
  buildNarrationCatalog,
  normalizeSentenceTimings,
} from './exportNarrationManifest.mjs';
import { NARRATION_BASE, VOICE, narrationAudioUrl } from '../../src/lib/academy/narrationScript.mjs';
import {
  READ_ALONG_EDGE_S,
  pauseAfter,
  renderedSentences,
  sentenceTimeline,
  sentenceWeight,
} from '../../src/lib/academy/readAlong.mjs';

const execFileAsync = promisify(execFile);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_VOICE_TIMINGS_OUT = path.join(ROOT, 'scripts/academy-voice/voiceTimings.json');
const MIN_AUDIO_BYTES = 2048;

const SILENCE_START_RE = /silence_start:\s*(-?\d+(?:\.\d+)?)/;
const SILENCE_END_RE = /silence_end:\s*(-?\d+(?:\.\d+)?)(?:\s*\|\s*silence_duration:\s*(-?\d+(?:\.\d+)?))?/;

/** Parse ffmpeg silencedetect stderr lines into sorted integer-ms intervals. */
export function parseSilenceDetect(stderr, durationMs) {
  const intervals = [];
  let openStartMs = null;
  for (const line of String(stderr || '').split(/\r?\n/)) {
    const startMatch = SILENCE_START_RE.exec(line);
    if (startMatch) {
      const val = Math.max(0, Math.round(Number(startMatch[1]) * 1000));
      openStartMs = val;
      continue;
    }
    const endMatch = SILENCE_END_RE.exec(line);
    if (endMatch) {
      const endMs = Math.max(0, Math.round(Number(endMatch[1]) * 1000));
      let startMs = openStartMs;
      if (startMs === null && endMatch[2] !== undefined) {
        startMs = Math.max(0, Math.round((Number(endMatch[1]) - Number(endMatch[2])) * 1000));
      }
      openStartMs = null;
      if (startMs !== null && endMs > startMs) {
        intervals.push({ startMs, endMs, durMs: endMs - startMs });
      }
    }
  }
  if (openStartMs !== null && Number.isFinite(durationMs) && durationMs > openStartMs) {
    const endMs = Math.round(durationMs);
    if (endMs > openStartMs) intervals.push({ startMs: openStartMs, endMs, durMs: endMs - openStartMs });
  }
  intervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return intervals;
}

async function runFfprobeDurationSec(filePath) {
  const { stdout } = await execFileAsync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', filePath],
    { maxBuffer: 4 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout);
  const durationSec = Number(parsed?.format?.duration);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error(`Invalid ffprobe duration for ${filePath}: ${stdout}`);
  }
  return durationSec;
}

async function runSilenceDetect(filePath, noiseDb, minDurationSec, durationMs) {
  const { stderr } = await execFileAsync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostdin',
      '-i', filePath,
      '-af', `silencedetect=noise=${noiseDb}dB:d=${minDurationSec}`,
      '-f', 'null',
      '-',
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  return parseSilenceDetect(stderr, durationMs);
}

function overlaps(a, b) {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

/**
 * Combine primary (-50 dB digital-silence) and secondary (-38 dB speech-floor,
 * optional -34 dB fallback) silence intervals into a clean, non-overlapping,
 * tier-tagged candidate list strictly inside speech bounds.
 */
export function buildInteriorCandidates({ deepSilences, midSilences, softSilences = [], firstSpeechStartMs, lastSpeechEndMs }) {
  const isInterior = (s) => s.startMs > firstSpeechStartMs + 40 && s.endMs < lastSpeechEndMs - 40;

  // Merge adjacent -50 dB intervals split by a tiny <=35ms noise click when
  // both lie inside a single continuous -38 dB silence.
  const deepRaw = deepSilences.filter(isInterior);
  const mergedDeep = [];
  for (const s of deepRaw) {
    const prev = mergedDeep[mergedDeep.length - 1];
    if (prev && s.startMs - prev.endMs <= 35) {
      const bridgedByMid = midSilences.some((m) => m.startMs <= prev.startMs + 25 && m.endMs >= s.endMs - 25);
      if (bridgedByMid) {
        prev.endMs = s.endMs;
        prev.durMs = prev.endMs - prev.startMs;
        continue;
      }
    }
    mergedDeep.push({ startMs: s.startMs, endMs: s.endMs, durMs: s.durMs, tier: 0 });
  }

  const candidates = [...mergedDeep];

  for (const m of midSilences.filter(isInterior)) {
    if (!candidates.some((c) => overlaps(c, m))) {
      candidates.push({ startMs: m.startMs, endMs: m.endMs, durMs: m.durMs, tier: 1 });
    }
  }

  for (const s of softSilences.filter(isInterior)) {
    if (!candidates.some((c) => overlaps(c, s))) {
      candidates.push({ startMs: s.startMs, endMs: s.endMs, durMs: s.durMs, tier: 2 });
    }
  }

  candidates.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return candidates;
}

/** Extract leading speech start and trailing speech end from detected silences. */
export function detectSpeechEdges({ deepSilences, midSilences, durationMs, hardMaxEndMs }) {
  const edgeLimitStart = Math.min(900, Math.max(100, Math.floor(hardMaxEndMs * 0.4)));
  const pickLead = (list) => list.find((s) => s.startMs <= 40 && s.endMs >= 50 && s.endMs <= edgeLimitStart);
  const lead = pickLead(deepSilences) || pickLead(midSilences);
  const defaultLead = Math.min(Math.round(READ_ALONG_EDGE_S * 1000), Math.max(0, Math.floor(hardMaxEndMs / 4)));
  const firstSpeechStartMs = lead ? Math.max(0, Math.min(lead.endMs, hardMaxEndMs - 1)) : defaultLead;

  const pickTrail = (list) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      if (s.endMs >= durationMs - 120 && s.startMs > firstSpeechStartMs + 40 && s.startMs >= durationMs - 1500) {
        return s;
      }
    }
    return null;
  };
  const trail = pickTrail(deepSilences) || pickTrail(midSilences);
  const defaultTrail = Math.min(
    hardMaxEndMs,
    Math.max(firstSpeechStartMs + 1, Math.round(durationMs - READ_ALONG_EDGE_S * 1000)),
  );
  const lastSpeechEndMs = trail
    ? Math.max(firstSpeechStartMs + 1, Math.min(trail.startMs, hardMaxEndMs))
    : defaultTrail;

  return { firstSpeechStartMs, lastSpeechEndMs };
}

/**
 * Interpolate boundaries smoothly between two exact acoustic anchors when one
 * or more interior boundaries had no audible >=120 ms silence gap.
 */
function interpolateSegmentSpans(startMs, endMs, segWeights, segPauses) {
  const count = segWeights.length;
  if (count === 1) {
    return [[startMs, Math.max(startMs + 1, endMs)]];
  }
  const avail = endMs - startMs;
  const rawPauseSum = segPauses.reduce((a, b) => a + b, 0);
  // Reserve at least 1 ms per sentence and never let pauses consume > 50% of the span
  const maxPauseBudget = Math.max(0, Math.min(avail - count, Math.floor(avail * 0.5)));
  const pauseScale = rawPauseSum > maxPauseBudget && rawPauseSum > 0 ? maxPauseBudget / rawPauseSum : 1;
  const scaledPauses = segPauses.map((p) => p * pauseScale);
  const speechBudget = Math.max(count, avail - scaledPauses.reduce((a, b) => a + b, 0));
  const weightSum = segWeights.reduce((a, b) => a + b, 0) || count;

  const spans = [];
  let cursor = startMs;
  for (let i = 0; i < count; i++) {
    const sStart = i === 0 ? startMs : Math.round(cursor);
    const spoken = (segWeights[i] / weightSum) * speechBudget;
    cursor += spoken;
    const isLast = i === count - 1;
    let sEnd = isLast ? endMs : Math.round(cursor);
    const minRemaining = count - 1 - i;
    const maxEnd = endMs - minRemaining;
    if (sEnd > maxEnd) sEnd = maxEnd;
    if (sEnd <= sStart) sEnd = sStart + 1;
    spans.push([sStart, sEnd]);
    if (!isLast) {
      cursor = Math.max(sEnd, cursor + scaledPauses[i]);
    }
  }
  return spans;
}

/**
 * Align the N sentences of a recording to detected real acoustic silences using
 * exact monotonic Viterbi DP. Guarantees valid, monotonic integer-ms spans
 * strictly within [0, hardMaxEndMs] and reports exact match diagnostics.
 */
export function alignSentencesToSilences(sentences, durationSec, { deepSilences, midSilences, softSilences = [] }) {
  const list = sentences.map((s) => (typeof s === 'string' ? s : s.text));
  const N = list.length;
  if (N === 0) throw new Error('Cannot align empty sentence list');

  const durationMs = durationSec * 1000;
  const hardMaxEndMs = Math.max(N, Math.floor(durationMs) - 1);
  const { firstSpeechStartMs, lastSpeechEndMs } = detectSpeechEdges({
    deepSilences,
    midSilences,
    durationMs,
    hardMaxEndMs,
  });

  if (N === 1) {
    const startMs = Math.min(firstSpeechStartMs, hardMaxEndMs - 1);
    const endMs = Math.max(startMs + 1, Math.min(lastSpeechEndMs, hardMaxEndMs));
    return {
      spans: [[startMs, endMs]],
      matchedBoundaries: 0,
      totalBoundaries: 0,
      boundaryShiftsMs: [],
      deepMatches: 0,
      midMatches: 0,
      softMatches: 0,
    };
  }

  const K = N - 1;
  const weights = list.map((s) => Math.max(1, sentenceWeight(s)));
  const expectedPauses = list.slice(0, K).map((s) => Math.round(pauseAfter(s, VOICE.pauses) * 1000));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const totalExpectedPause = expectedPauses.reduce((a, b) => a + b, 0);
  const totalSpeechMs = Math.max(100, lastSpeechEndMs - firstSpeechStartMs - totalExpectedPause);
  const baseRate = totalWeight / totalSpeechMs;
  const estSpeech = weights.map((w) => w / baseRate);

  // Prior weighted-estimate boundary midpoints (and baseline for shift measurement)
  const estBoundaryStartMs = new Array(K);
  const estBoundaryEndMs = new Array(K);
  const estBoundaryMidMs = new Array(K);
  let tCursor = firstSpeechStartMs;
  for (let k = 0; k < K; k++) {
    tCursor += estSpeech[k];
    estBoundaryStartMs[k] = tCursor;
    estBoundaryEndMs[k] = tCursor + expectedPauses[k];
    estBoundaryMidMs[k] = tCursor + expectedPauses[k] / 2;
    tCursor += expectedPauses[k];
  }

  const candidates = buildInteriorCandidates({
    deepSilences,
    midSilences,
    softSilences,
    firstSpeechStartMs,
    lastSpeechEndMs,
  });
  const M = candidates.length;

  // Prefix sums for O(1) segment expectation queries
  const prefSpeech = new Array(N + 1).fill(0);
  for (let i = 0; i < N; i++) prefSpeech[i + 1] = prefSpeech[i] + estSpeech[i];
  const prefPause = new Array(K + 1).fill(0);
  for (let k = 0; k < K; k++) prefPause[k + 1] = prefPause[k] + expectedPauses[k];

  const FLOOR_MS = 350;
  const SKIP_PENALTY = 18.0;
  const TIER_PENALTY = [0.0, 4.0, 8.0];
  const TIER_DUR_OFFSET = [14, 28, 35];

  function pauseMatchCost(k, m) {
    const c = candidates[m];
    const targetDur = expectedPauses[k] + TIER_DUR_OFFSET[c.tier];
    const diffMs = c.durMs - targetDur;
    // Digital zero pauses from renderNarration.py are almost never much shorter
    // than expectedPauseMs, though soft trailing fades can lengthen them slightly.
    const normDiff = diffMs < 0 ? (-diffMs) / 45 : diffMs / 90;
    const durCost = 3.0 * normDiff * normDiff;
    const midMs = (c.startMs + c.endMs) / 2;
    const posScale = Math.max(2500, totalSpeechMs * 0.25);
    const posCost = 0.5 * ((midMs - estBoundaryMidMs[k]) / posScale) ** 2;
    return durCost + TIER_PENALTY[c.tier] + posCost;
  }

  function segmentSpeechCost(prevK, nextK, prevEndMs, nextStartMs) {
    const skipped = nextK - prevK - 1;
    const segCount = skipped + 1;
    const actualSpanMs = nextStartMs - prevEndMs;
    if (actualSpanMs < Math.max(50, segCount * 35)) return Infinity;
    const segEstSpeechMs = prefSpeech[nextK + 1] - prefSpeech[prevK + 1];
    const segSkippedPauseMs = skipped > 0 ? prefPause[nextK] - prefPause[prevK + 1] : 0;
    const segEstTotalMs = segEstSpeechMs + segSkippedPauseMs;
    const ratio = (actualSpanMs + FLOOR_MS) / (segEstTotalMs + FLOOR_MS);
    if (ratio < 0.22 || ratio > 4.8) return Infinity;
    const logRatio = Math.log(ratio);
    return 4.0 * logRatio * logRatio + skipped * SKIP_PENALTY;
  }

  // DP states:
  //   Start sentinel: (k = -1, m = -1) -> cost 0
  //   Interior match: (k in 0..K-1, m in 0..M-1)
  //   End sentinel:   (k = K, m = M)
  const dp = Array.from({ length: K }, () => new Float64Array(M).fill(Infinity));
  const backK = Array.from({ length: K }, () => new Int32Array(M).fill(-2));
  const backM = Array.from({ length: K }, () => new Int32Array(M).fill(-2));

  // Transitions from start sentinel (-1, -1) to (k, m)
  for (let k = 0; k < K; k++) {
    for (let m = 0; m < M; m++) {
      const segCost = segmentSpeechCost(-1, k, firstSpeechStartMs, candidates[m].startMs);
      if (!Number.isFinite(segCost)) continue;
      const total = segCost + pauseMatchCost(k, m);
      if (total < dp[k][m]) {
        dp[k][m] = total;
        backK[k][m] = -1;
        backM[k][m] = -1;
      }
    }
  }

  // Transitions between interior matched states (prevK, prevM) -> (k, m)
  for (let k = 1; k < K; k++) {
    for (let m = 1; m < M; m++) {
      const pCost = pauseMatchCost(k, m);
      // Skip absurdly mismatched pause candidates early for speed & clarity
      if (pCost > 80) continue;
      let best = dp[k][m];
      let bestPK = backK[k][m];
      let bestPM = backM[k][m];
      const nextStart = candidates[m].startMs;
      for (let prevK = 0; prevK < k; prevK++) {
        const dpRow = dp[prevK];
        for (let prevM = 0; prevM < m; prevM++) {
          const prevCost = dpRow[prevM];
          if (!Number.isFinite(prevCost)) continue;
          const segCost = segmentSpeechCost(prevK, k, candidates[prevM].endMs, nextStart);
          if (!Number.isFinite(segCost)) continue;
          const cand = prevCost + segCost + pCost;
          if (cand < best) {
            best = cand;
            bestPK = prevK;
            bestPM = prevM;
          }
        }
      }
      dp[k][m] = best;
      backK[k][m] = bestPK;
      backM[k][m] = bestPM;
    }
  }

  // Transitions to end sentinel (K, M)
  let bestEndCost = segmentSpeechCost(-1, K, firstSpeechStartMs, lastSpeechEndMs);
  let endPK = -1;
  let endPM = -1;
  // Always allow full fallback even if speaking rate was extreme
  if (!Number.isFinite(bestEndCost)) {
    bestEndCost = K * SKIP_PENALTY + 1000;
  }

  for (let prevK = 0; prevK < K; prevK++) {
    for (let prevM = 0; prevM < M; prevM++) {
      const prevCost = dp[prevK][prevM];
      if (!Number.isFinite(prevCost)) continue;
      const segCost = segmentSpeechCost(prevK, K, candidates[prevM].endMs, lastSpeechEndMs);
      if (!Number.isFinite(segCost)) continue;
      const cand = prevCost + segCost;
      if (cand < bestEndCost) {
        bestEndCost = cand;
        endPK = prevK;
        endPM = prevM;
      }
    }
  }

  // Reconstruct matched boundary anchors: [{ k, m }]
  const matched = [];
  let curK = endPK;
  let curM = endPM;
  while (curK >= 0 && curM >= 0) {
    matched.push({ k: curK, m: curM });
    const nextK = backK[curK][curM];
    const nextM = backM[curK][curM];
    curK = nextK;
    curM = nextM;
  }
  matched.reverse();

  // Build spans segment-by-segment between matched acoustic anchors
  const spans = [];
  let prevBoundaryIdx = -1;
  let segStartMs = firstSpeechStartMs;

  for (const anchor of matched) {
    const c = candidates[anchor.m];
    const segEndMs = c.startMs;
    const segWeights = weights.slice(prevBoundaryIdx + 1, anchor.k + 1);
    const segPauses = expectedPauses.slice(prevBoundaryIdx + 1, anchor.k);
    spans.push(...interpolateSegmentSpans(segStartMs, segEndMs, segWeights, segPauses));
    prevBoundaryIdx = anchor.k;
    segStartMs = c.endMs;
  }

  // Final segment from last matched anchor to lastSpeechEndMs
  {
    const segWeights = weights.slice(prevBoundaryIdx + 1, N);
    const segPauses = expectedPauses.slice(prevBoundaryIdx + 1, K);
    spans.push(...interpolateSegmentSpans(segStartMs, lastSpeechEndMs, segWeights, segPauses));
  }

  // Strict monotonic integer clamp within [0, hardMaxEndMs]
  const cleanSpans = [];
  for (let i = 0; i < N; i++) {
    let s = Math.round(spans[i][0]);
    let e = Math.round(spans[i][1]);
    if (s < 0) s = 0;
    if (i > 0 && s < cleanSpans[i - 1][1]) s = cleanSpans[i - 1][1];
    const remaining = N - 1 - i;
    const maxS = hardMaxEndMs - remaining - 1;
    if (s > maxS) s = Math.max(i > 0 ? cleanSpans[i - 1][1] : 0, maxS);
    const maxE = hardMaxEndMs - remaining;
    if (e > maxE) e = maxE;
    if (e <= s) e = s + 1;
    cleanSpans.push([s, e]);
  }

  // Compute shift vs weighted estimate at every interior boundary
  const boundaryShiftsMs = [];
  for (let k = 0; k < K; k++) {
    const actualStartOfNext = cleanSpans[k + 1][0];
    const estStartOfNext = estBoundaryEndMs[k];
    boundaryShiftsMs.push(Math.abs(actualStartOfNext - estStartOfNext));
  }

  let deepMatches = 0;
  let midMatches = 0;
  let softMatches = 0;
  for (const { m } of matched) {
    const tier = candidates[m].tier;
    if (tier === 0) deepMatches += 1;
    else if (tier === 1) midMatches += 1;
    else softMatches += 1;
  }

  return {
    spans: cleanSpans,
    matchedBoundaries: matched.length,
    totalBoundaries: K,
    boundaryShiftsMs,
    deepMatches,
    midMatches,
    softMatches,
  };
}

async function downloadWithRetry(url, destPath, attempts = 5) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size >= MIN_AUDIO_BYTES) {
    return { cached: true, bytes: fs.statSync(destPath).size };
  }
  const partPath = `${destPath}.${process.pid}.part`;
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.length < MIN_AUDIO_BYTES) throw new Error(`Truncated audio (${buf.length} bytes) for ${url}`);
      fs.writeFileSync(partPath, buf);
      fs.renameSync(partPath, destPath);
      return { cached: false, bytes: buf.length };
    } catch (error) {
      lastError = error;
      try { if (fs.existsSync(partPath)) fs.rmSync(partPath); } catch {}
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
      }
    }
  }
  throw lastError;
}

async function runPool(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await workerFn(items[index], index);
    }
  }
  const workers = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

export async function measureRecordingFile(filePath, text) {
  const sentences = renderedSentences(text);
  const durationSec = await runFfprobeDurationSec(filePath);
  const durationMs = durationSec * 1000;
  const [deepSilences, midSilences] = await Promise.all([
    runSilenceDetect(filePath, -50, 0.14, durationMs),
    runSilenceDetect(filePath, -38, 0.14, durationMs),
  ]);

  const hardMaxEndMs = Math.max(sentences.length, Math.floor(durationMs) - 1);
  const { firstSpeechStartMs, lastSpeechEndMs } = detectSpeechEdges({
    deepSilences,
    midSilences,
    durationMs,
    hardMaxEndMs,
  });
  const preliminary = buildInteriorCandidates({
    deepSilences,
    midSilences,
    firstSpeechStartMs,
    lastSpeechEndMs,
  });

  let softSilences = [];
  if (sentences.length > 1 && preliminary.length < sentences.length - 1) {
    softSilences = await runSilenceDetect(filePath, -34, 0.12, durationMs);
  }

  const aligned = alignSentencesToSilences(sentences, durationSec, {
    deepSilences,
    midSilences,
    softSilences,
  });

  // Strict self-verification against production manifest & readAlong validators
  const normalized = normalizeSentenceTimings(aligned.spans);
  if (!normalized || normalized.length !== sentences.length) {
    throw new Error(`normalizeSentenceTimings failed for ${filePath}`);
  }
  const maxAllowed = Math.floor(durationMs);
  for (let i = 0; i < normalized.length; i++) {
    const [s, e] = normalized[i];
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e <= s || e >= maxAllowed) {
      throw new Error(`Span [${s}, ${e}] out of strict bounds [0, ${maxAllowed}) for ${filePath}`);
    }
    if (i > 0 && s < normalized[i - 1][1]) {
      throw new Error(`Non-monotonic spans at ${i} for ${filePath}`);
    }
  }
  const timeline = sentenceTimeline(sentences, durationSec, VOICE.pauses, normalized);
  if (!timeline || timeline.length !== sentences.length) {
    throw new Error(`sentenceTimeline rejected exact spans for ${filePath}`);
  }
  for (let i = 0; i < normalized.length; i++) {
    if (timeline[i].start !== normalized[i][0] / 1000 || timeline[i].end !== normalized[i][1] / 1000) {
      throw new Error(`sentenceTimeline fell back instead of using exact spans for ${filePath}`);
    }
  }

  return {
    durationSec,
    sentenceCount: sentences.length,
    spans: normalized,
    matchedBoundaries: aligned.matchedBoundaries,
    totalBoundaries: aligned.totalBoundaries,
    boundaryShiftsMs: aligned.boundaryShiftsMs,
    deepMatches: aligned.deepMatches,
    midMatches: aligned.midMatches,
    softMatches: aligned.softMatches,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const option = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx === -1 ? fallback : args[idx + 1];
  };
  const dryRun = args.includes('--dry-run');
  const limit = Number(option('--limit', 0)) || 0;
  const dlConcurrency = Math.max(1, Number(option('--concurrency', 16)) || 16);
  const measureConcurrency = Math.max(1, Number(option('--measure-concurrency', Math.min(8, os.cpus().length || 4))) || 8);
  const language = option('--lang', 'en');
  if (!['en','es'].includes(language)) throw new Error('Use --lang en or --lang es');
  const outPath = path.resolve(option('--out', language === 'es' ? SPANISH_TIMINGS_FILE : DEFAULT_VOICE_TIMINGS_OUT));
  if (limit && !dryRun && [DEFAULT_VOICE_TIMINGS_OUT, SPANISH_TIMINGS_FILE].includes(outPath)) {
    throw new Error('Use --out with a separate file for a partial measurement');
  }
  const defaultCacheRoot = process.env.TMPDIR || os.tmpdir();
  const cacheDir = path.resolve(option('--cache-dir', path.join(defaultCacheRoot, 'audio-cache')));

  const catalog = await buildNarrationCatalog();
  const uniqueRecordings = new Map();
  for (const entry of catalog) {
    if (entry.lang !== language) continue;
    if (!uniqueRecordings.has(entry.hash)) uniqueRecordings.set(entry.hash, entry);
  }
  let targets = [...uniqueRecordings.values()].sort((a, b) => a.hash.localeCompare(b.hash));
  if (limit > 0) targets = targets.slice(0, limit);

  fs.mkdirSync(cacheDir, { recursive: true });
  const startedAt = Date.now();
  console.log(`Downloading ${targets.length} live ${language} recordings to ${cacheDir} (concurrency=${dlConcurrency})...`);

  let cachedCount = 0;
  let fetchedCount = 0;
  let downloadedBytes = 0;
  await runPool(targets, dlConcurrency, async (entry, idx) => {
    const url = narrationAudioUrl(NARRATION_BASE, entry.lang, entry.hash);
    const filePath = path.join(cacheDir, `${entry.hash}.m4a`);
    const res = await downloadWithRetry(url, filePath);
    if (res.cached) cachedCount += 1;
    else fetchedCount += 1;
    downloadedBytes += res.bytes;
    const done = cachedCount + fetchedCount;
    if (done % 200 === 0 || done === targets.length) {
      console.log(`  downloads: ${done}/${targets.length} (fetched=${fetchedCount}, cached=${cachedCount})`);
    }
    return idx;
  });

  console.log(`Measuring acoustic sentence timings for ${targets.length} recordings (concurrency=${measureConcurrency})...`);
  let measuredCount = 0;
  const measured = await runPool(targets, measureConcurrency, async (entry) => {
    const filePath = path.join(cacheDir, `${entry.hash}.m4a`);
    const result = await measureRecordingFile(filePath, entry.text);
    measuredCount += 1;
    if (measuredCount % 200 === 0 || measuredCount === targets.length) {
      console.log(`  measured: ${measuredCount}/${targets.length}`);
    }
    return { hash: entry.hash, lessonId: entry.lessonId, pageIndex: entry.pageIndex, ...result };
  });

  const sortedMap = {};
  let totalSentences = 0;
  let totalBoundaries = 0;
  let matchedBoundaries = 0;
  let deepMatches = 0;
  let midMatches = 0;
  let softMatches = 0;
  let sumShiftMs = 0;
  let maxShiftMs = 0;
  let maxShiftMeta = null;
  let unmatchedPages = 0;

  for (const item of measured.sort((a, b) => a.hash.localeCompare(b.hash))) {
    sortedMap[item.hash] = item.spans;
    totalSentences += item.sentenceCount;
    totalBoundaries += item.totalBoundaries;
    matchedBoundaries += item.matchedBoundaries;
    deepMatches += item.deepMatches;
    midMatches += item.midMatches;
    softMatches += item.softMatches;
    if (item.matchedBoundaries < item.totalBoundaries) unmatchedPages += 1;
    for (const shift of item.boundaryShiftsMs) {
      sumShiftMs += shift;
      if (shift > maxShiftMs) {
        maxShiftMs = shift;
        maxShiftMeta = { hash: item.hash, lessonId: item.lessonId, pageIndex: item.pageIndex };
      }
    }
  }

  const matchPct = totalBoundaries ? ((matchedBoundaries / totalBoundaries) * 100).toFixed(2) : '100.00';
  const meanShiftMs = totalBoundaries ? (sumShiftMs / totalBoundaries).toFixed(1) : '0.0';
  const payload = JSON.stringify(sortedMap) + '\n';

  if (!dryRun) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const part = `${outPath}.${process.pid}.part`;
    fs.writeFileSync(part, payload, 'utf8');
    fs.renameSync(part, outPath);
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(JSON.stringify({
    totalMeasured: measured.length,
    totalSentences,
    totalInteriorBoundaries: totalBoundaries,
    matchedAcousticBoundaries: matchedBoundaries,
    acousticMatchPct: Number(matchPct),
    deepMatches50dB: deepMatches,
    midMatches38dB: midMatches,
    softMatches34dB: softMatches,
    pagesWithAnyInterpolatedBoundary: unmatchedPages,
    meanShiftVsEstimateMs: Number(meanShiftMs),
    maxShiftVsEstimateMs: Math.round(maxShiftMs),
    maxShiftExample: maxShiftMeta,
    outputBytes: Buffer.byteLength(payload, 'utf8'),
    downloadedMb: Number((downloadedBytes / (1024 * 1024)).toFixed(1)),
    elapsedSec: Number(elapsedSec),
    dryRun,
    outPath: dryRun ? null : outPath,
  }, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error?.stack || error?.message || String(error));
    process.exit(1);
  });
}
