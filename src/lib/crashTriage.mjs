/**
 * src/lib/crashTriage.mjs
 *
 * Zero-dependency server-side crash triage, fingerprinting, stale-SHA
 * classification, and private Source Map v3 VLQ symbolication.
 *
 * Designed for fail-open enrichment inside /api/client-crash so crash
 * ingestion never throws or drops a valid report.
 *
 * Security: `.map` artifacts are ONLY read from a private local/configured
 * directory (`CRASH_SOURCEMAP_DIR` or explicit `sourceMapDir` / `mapLoader`)
 * with strict path-traversal containment. Source maps are never served publicly.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Int8Array(128).fill(-1);
for (let i = 0; i < BASE64_CHARS.length; i += 1) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const ISO_TS_RE = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;
const URL_RE = /https?:\/\/[^\s)'"`]+/gi;
const LONG_HEX_RE = /\b(?:0x)?[0-9a-f]{8,}\b/gi;
const NUMBER_RE = /\b\d+(?:\.\d+)?\b/g;

/**
 * Normalizes a route path so dynamic IDs, UUIDs, and query strings collapse
 * into a stable canonical route pattern.
 */
export function normalizeRoute(rawRoute) {
  if (!rawRoute || typeof rawRoute !== 'string') return '/';
  let cleaned = rawRoute.trim();
  // Strip protocol + origin if a full URL was passed.
  cleaned = cleaned.replace(/^https?:\/\/[^/?#]+/i, '');
  // Strip query string and hash fragment.
  cleaned = cleaned.split(/[?#]/)[0] || '/';
  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`;
  // Collapse dynamic path segments (UUIDs, long hex hashes, purely numeric IDs).
  const segments = cleaned.split('/').map((seg) => {
    if (!seg) return '';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)) return ':id';
    if (/^\d+$/.test(seg)) return ':id';
    if (/^[0-9a-f]{16,}$/i.test(seg)) return ':id';
    return seg;
  });
  let out = segments.join('/').replace(/\/{2,}/g, '/');
  if (out.length > 1 && out.endsWith('/')) out = out.slice(0, -1);
  return out || '/';
}

/**
 * Normalizes an error message by replacing volatile tokens (UUIDs, URLs,
 * timestamps, hex hashes, standalone numbers) with stable placeholders.
 */
export function normalizeErrorMessage(rawMessage) {
  if (!rawMessage) return '';
  return String(rawMessage)
    .replace(UUID_RE, '<uuid>')
    .replace(ISO_TS_RE, '<ts>')
    .replace(URL_RE, '<url>')
    .replace(LONG_HEX_RE, '<hex>')
    .replace(NUMBER_RE, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * Normalizes a chunk/script path so content hashes do not split identical
 * crashes across rebuilds.
 */
export function normalizeScriptPath(rawFile) {
  if (!rawFile || typeof rawFile !== 'string') return '';
  let file = rawFile.trim();
  file = file.replace(/^webpack-internal:\/\/\/(?:\([^)]+\)\/)?/, '');
  file = file.replace(/^https?:\/\/[^/?#]+/i, '');
  file = file.split(/[?#]/)[0];
  // Next.js chunk hashes: `pages/hub/messenger-a1b2c3d4e5f6.js` -> `pages/hub/messenger-<hash>.js`
  // and `1234-a1b2c3d4e5f6.js` -> `<chunk>-<hash>.js`
  file = file.replace(/(^|\/)\d+-[0-9a-f]{8,}(\.[a-z0-9]+)$/i, '$1<chunk>-<hash>$2');
  file = file.replace(/([.-])[0-9a-f]{8,}(\.[a-z0-9]+)$/i, '$1<hash>$2');
  return file;
}

/**
 * Parses a single JS stack frame line (V8/Chromium or Safari/Firefox).
 */
export function parseStackFrame(line) {
  if (!line || typeof line !== 'string') return null;
  const trimmed = line.trim();
  if (!trimmed) return null;

  // V8 format: `at fnName (https://.../file.js:12:34)` or `at https://.../file.js:12:34`
  const v8WithFn = trimmed.match(/^at\s+(?:async\s+)?(.+?)\s+\((.+?):(\d+):(\d+)\)$/);
  if (v8WithFn) {
    return {
      raw: trimmed,
      functionName: v8WithFn[1].trim(),
      file: v8WithFn[2].trim(),
      line: Number(v8WithFn[3]),
      column: Number(v8WithFn[4]),
    };
  }
  const v8Anon = trimmed.match(/^at\s+(?:async\s+)?(.+?):(\d+):(\d+)$/);
  if (v8Anon) {
    return {
      raw: trimmed,
      functionName: '<anonymous>',
      file: v8Anon[1].trim(),
      line: Number(v8Anon[2]),
      column: Number(v8Anon[3]),
    };
  }

  // Safari / Firefox format: `fnName@https://.../file.js:12:34` or `@https://.../file.js:12:34`
  const safari = trimmed.match(/^(.*?)@(.+?):(\d+):(\d+)$/);
  if (safari) {
    return {
      raw: trimmed,
      functionName: safari[1].trim() || '<anonymous>',
      file: safari[2].trim(),
      line: Number(safari[3]),
      column: Number(safari[4]),
    };
  }

  return null;
}

/**
 * Extracts a stable normalized top frame from a JS stack or React componentStack.
 */
export function extractNormalizedTopFrame(stack, componentStack = '') {
  if (typeof stack === 'string' && stack.trim()) {
    const lines = stack.split(/\r?\n/);
    for (const line of lines) {
      const parsed = parseStackFrame(line);
      if (!parsed) continue;
      const normFile = normalizeScriptPath(parsed.file);
      const normFn = parsed.functionName.replace(/^Object\./, '');
      return `${normFn}@${normFile}`;
    }
  }
  if (typeof componentStack === 'string' && componentStack.trim()) {
    const compMatch = componentStack.match(/\bat\s+([A-Za-z0-9_$]+)/);
    if (compMatch) {
      return `component:${compMatch[1]}`;
    }
  }
  return 'unknown_frame';
}

/**
 * Normalizes `(route, errorName, message, topFrame)` into a stable fingerprint
 * so duplicate crashes group cleanly across users and builds.
 */
export function normalizeCrashSignature({
  route = '/',
  errorName = 'Error',
  message = '',
  stack = '',
  componentStack = '',
} = {}) {
  const normRoute = normalizeRoute(route);
  const normErrorName = String(errorName || 'Error').trim().slice(0, 80) || 'Error';
  const normMessage = normalizeErrorMessage(message);
  const topFrame = extractNormalizedTopFrame(stack, componentStack);

  const signatureKey = `${normRoute}|${normErrorName}|${normMessage}|${topFrame}`;
  const fingerprint = createHash('sha256').update(signatureKey).digest('hex').slice(0, 16);

  return {
    fingerprint,
    signatureKey,
    route: normRoute,
    errorName: normErrorName,
    message: normMessage,
    topFrame,
  };
}

const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;

function normalizeSha(val) {
  if (!val || typeof val !== 'string') return '';
  return val.trim().toLowerCase();
}

function isHexSha(val) {
  return Boolean(val && HEX_SHA_RE.test(val));
}

function shasMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  if (minLen < 7) return false;
  return a.startsWith(b) || b.startsWith(a);
}

function parseEnvList(envValue) {
  if (!envValue || typeof envValue !== 'string') return [];
  return envValue
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasKnownFixedFingerprint(fingerprint, knownFixedFingerprints) {
  if (!fingerprint || !knownFixedFingerprints) return false;
  if (knownFixedFingerprints instanceof Set) return knownFixedFingerprints.has(fingerprint);
  if (Array.isArray(knownFixedFingerprints)) return knownFixedFingerprints.includes(fingerprint);
  if (typeof knownFixedFingerprints === 'string') {
    return parseEnvList(knownFixedFingerprints).includes(fingerprint);
  }
  if (typeof knownFixedFingerprints === 'object') {
    return Boolean(knownFixedFingerprints[fingerprint]);
  }
  return false;
}

/**
 * Classifies whether a crash comes from a stale browser bundle already fixed
 * on the live server vs an active regression on the current build.
 */
export function classifyCrashFreshness({
  clientSha = '',
  buildId = '',
  serverSha = undefined,
  knownFixedShas = undefined,
  fingerprint = '',
  knownFixedFingerprints = undefined,
} = {}) {
  const rawClient = normalizeSha(clientSha || buildId);
  const clientIsHexSha = isHexSha(rawClient);
  const normClient = clientIsHexSha ? rawClient : '';

  const resolvedServer =
    serverSha !== undefined
      ? serverSha
      : process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_COMMIT_SHA || '';
  const normServer = normalizeSha(resolvedServer);

  const fixedShaList = Array.isArray(knownFixedShas)
    ? knownFixedShas
    : knownFixedShas instanceof Set
      ? [...knownFixedShas]
      : parseEnvList(process.env.CRASH_KNOWN_FIXED_SHAS);

  const normFixedShas = fixedShaList.map(normalizeSha).filter(isHexSha);

  const resolvedKnownFixedFingerprints =
    knownFixedFingerprints !== undefined
      ? knownFixedFingerprints
      : parseEnvList(process.env.CRASH_KNOWN_FIXED_FINGERPRINTS);

  // 1. Explicit known-fixed SHA match (hex git SHAs only)
  if (normClient && normFixedShas.some((fixed) => shasMatch(normClient, fixed))) {
    return {
      status: 'stale_bundle_already_fixed',
      stale: true,
      reason: 'client_sha_in_known_fixed_registry',
      clientSha: normClient,
      serverSha: normServer || null,
    };
  }

  // 2. Compare valid hex client SHA against current live server SHA.
  //    Never compare a non-hex Next.js nanoid buildId against a git commit SHA.
  if (normClient && normServer) {
    if (shasMatch(normClient, normServer)) {
      return {
        status: 'active_regression',
        stale: false,
        reason: 'matches_current_server_sha',
        clientSha: normClient,
        serverSha: normServer,
      };
    }
    return {
      status: 'stale_bundle_already_fixed',
      stale: true,
      reason: 'client_sha_behind_server_sha',
      clientSha: normClient,
      serverSha: normServer,
    };
  }

  // 3. Known-fixed fingerprint match when client SHA was omitted or non-hex
  if (hasKnownFixedFingerprint(fingerprint, resolvedKnownFixedFingerprints)) {
    return {
      status: 'stale_bundle_already_fixed',
      stale: true,
      reason: 'known_fixed_fingerprint',
      clientSha: normClient || null,
      serverSha: normServer || null,
    };
  }

  // 4. Non-hex client build identifier (e.g., Next.js nanoid buildId):
  //    never misclassify as stale_bundle_already_fixed.
  if (rawClient && !clientIsHexSha) {
    return {
      status: 'active_regression',
      stale: false,
      reason: 'non_sha_client_build_id',
      clientSha: null,
      serverSha: normServer || null,
    };
  }

  // 5. Fail-safe default: never silence an active/untagged crash
  return {
    status: 'active_regression',
    stale: false,
    reason: normClient ? 'server_sha_unavailable' : 'client_sha_unavailable',
    clientSha: normClient || null,
    serverSha: normServer || null,
  };
}

/**
 * Decodes a single Base64-VLQ segment into an array of signed integers
 * (Source Map Revision 3 spec).
 */
export function decodeVlqSegment(segment) {
  const values = [];
  let i = 0;
  while (i < segment.length) {
    let result = 0;
    let shift = 0;
    let continuation = true;
    while (continuation) {
      if (i >= segment.length) return values;
      const code = segment.charCodeAt(i);
      i += 1;
      const digit = code < 128 ? BASE64_LOOKUP[code] : -1;
      if (digit === -1) return values;
      continuation = (digit & 32) !== 0;
      result += (digit & 31) << shift;
      shift += 5;
    }
    const isNegative = (result & 1) === 1;
    const magnitude = result >> 1;
    values.push(isNegative ? -magnitude : magnitude);
  }
  return values;
}

/**
 * Parses a Source Map v3 JSON object into a line-indexed lookup table.
 */
export function parseSourceMapV3(rawMap) {
  const mapObj = typeof rawMap === 'string' ? JSON.parse(rawMap) : rawMap;
  if (!mapObj || typeof mapObj.mappings !== 'string' || !Array.isArray(mapObj.sources)) {
    return null;
  }
  const sources = mapObj.sources;
  const names = Array.isArray(mapObj.names) ? mapObj.names : [];
  const lines = mapObj.mappings.split(';');
  const decodedLines = new Array(lines.length);

  let sourceIndex = 0;
  let originalLine = 0;
  let originalColumn = 0;
  let nameIndex = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const lineStr = lines[lineIdx];
    if (!lineStr) {
      decodedLines[lineIdx] = [];
      continue;
    }
    let generatedColumn = 0;
    const segments = lineStr.split(',');
    const entries = [];
    for (const seg of segments) {
      if (!seg) continue;
      const fields = decodeVlqSegment(seg);
      if (fields.length < 1) continue;
      generatedColumn += fields[0];
      if (fields.length >= 4) {
        sourceIndex += fields[1];
        originalLine += fields[2];
        originalColumn += fields[3];
        let name = null;
        if (fields.length >= 5) {
          nameIndex += fields[4];
          name = names[nameIndex] ?? null;
        }
        entries.push({
          generatedColumn,
          originalSource: sources[sourceIndex] ?? null,
          originalLine: originalLine + 1, // 1-based
          originalColumn: originalColumn + 1, // 1-based
          originalName: name,
        });
      }
    }
    decodedLines[lineIdx] = entries;
  }

  return { decodedLines };
}

/**
 * Looks up the original source position for a 1-based generated (line, column).
 */
export function lookupOriginalPosition(parsedMap, generatedLine, generatedColumn) {
  if (!parsedMap || !Array.isArray(parsedMap.decodedLines)) return null;
  const lineEntries = parsedMap.decodedLines[generatedLine - 1];
  if (!lineEntries || lineEntries.length === 0) return null;

  // Source Map generatedColumn is 0-based; JS Error stacks are 1-based.
  const targetCol = Math.max(0, generatedColumn - 1);

  // Binary search for greatest generatedColumn <= targetCol
  let lo = 0;
  let hi = lineEntries.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineEntries[mid].generatedColumn <= targetCol) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best === -1) best = 0;
  return lineEntries[best] || null;
}

/**
 * Safely resolves a candidate `.map` file inside a private `sourceMapDir`,
 * rejecting path traversal and non-`.map` files.
 */
function resolvePrivateSourceMapFile(sourceMapDir, generatedFile) {
  if (!sourceMapDir || !generatedFile) return null;
  const cleaned = generatedFile
    .replace(/^https?:\/\/[^/?#]+/i, '')
    .split(/[?#]/)[0]
    .replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || cleaned.includes('..')) return null;

  const resolvedRoot = path.resolve(sourceMapDir);
  const candidates = [];

  // e.g. `_next/static/chunks/pages/foo.js` -> `static/chunks/pages/foo.js.map`, `chunks/pages/foo.js.map`, `foo.js.map`
  const withoutNext = cleaned.replace(/^_next\//, '');
  const withoutStatic = withoutNext.replace(/^static\//, '');
  candidates.push(`${cleaned}.map`);
  if (withoutNext !== cleaned) candidates.push(`${withoutNext}.map`);
  if (withoutStatic !== withoutNext) candidates.push(`${withoutStatic}.map`);
  candidates.push(`${path.posix.basename(cleaned)}.map`);

  for (const rel of candidates) {
    if (!rel.endsWith('.map') || rel.includes('..') || rel.includes('\0')) continue;
    const fullPath = path.resolve(resolvedRoot, rel);
    if (!fullPath.startsWith(`${resolvedRoot}${path.sep}`)) continue;
    try {
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        return fullPath;
      }
    } catch {
      // Fail-open on filesystem errors
    }
  }
  return null;
}

/**
 * Symbolicates a minified stack trace using private server-side Source Map v3
 * artifacts (`sourceMapDir` / `CRASH_SOURCEMAP_DIR` or custom `mapLoader`).
 * Always fail-open: never throws on missing or malformed maps.
 */
export function symbolicateStackTrace(
  stack,
  { sourceMapDir = process.env.CRASH_SOURCEMAP_DIR || '', mapLoader = null, maxFrames = 15 } = {},
) {
  if (!stack || typeof stack !== 'string') {
    return { symbolicated: false, matchedFrames: 0, frames: [], symbolicatedStack: '' };
  }
  if (!sourceMapDir && typeof mapLoader !== 'function') {
    return { symbolicated: false, matchedFrames: 0, frames: [], symbolicatedStack: stack };
  }

  const parsedMapCache = new Map();
  const loadMapForFile = (generatedFile) => {
    if (parsedMapCache.has(generatedFile)) return parsedMapCache.get(generatedFile);
    let parsed = null;
    try {
      let rawMap = null;
      if (typeof mapLoader === 'function') {
        rawMap = mapLoader(generatedFile);
      } else if (sourceMapDir) {
        const mapPath = resolvePrivateSourceMapFile(sourceMapDir, generatedFile);
        if (mapPath) {
          rawMap = fs.readFileSync(mapPath, 'utf8');
        }
      }
      if (rawMap) {
        parsed = parseSourceMapV3(rawMap);
      }
    } catch {
      parsed = null;
    }
    parsedMapCache.set(generatedFile, parsed);
    return parsed;
  };

  const lines = stack.split(/\r?\n/);
  const outLines = [];
  const frames = [];
  let matchedFrames = 0;

  for (const line of lines) {
    if (frames.length >= maxFrames) {
      outLines.push(line);
      continue;
    }
    const parsed = parseStackFrame(line);
    if (!parsed) {
      outLines.push(line);
      continue;
    }
    const parsedMap = loadMapForFile(parsed.file);
    const original = parsedMap ? lookupOriginalPosition(parsedMap, parsed.line, parsed.column) : null;
    if (original && original.originalSource) {
      matchedFrames += 1;
      const fnLabel = original.originalName || parsed.functionName;
      frames.push({
        raw: parsed.raw,
        generatedFile: parsed.file,
        generatedLine: parsed.line,
        generatedColumn: parsed.column,
        originalSource: original.originalSource,
        originalLine: original.originalLine,
        originalColumn: original.originalColumn,
        originalName: original.originalName,
        symbolicated: true,
      });
      outLines.push(
        `    at ${fnLabel} (${original.originalSource}:${original.originalLine}:${original.originalColumn})`,
      );
    } else {
      frames.push({
        raw: parsed.raw,
        generatedFile: parsed.file,
        generatedLine: parsed.line,
        generatedColumn: parsed.column,
        originalSource: null,
        originalLine: null,
        originalColumn: null,
        originalName: null,
        symbolicated: false,
      });
      outLines.push(line);
    }
  }

  return {
    symbolicated: matchedFrames > 0,
    matchedFrames,
    frames,
    symbolicatedStack: outLines.join('\n'),
  };
}

/**
 * Formats the stack string persisted to `public.client_crash_log.stack`.
 * Always prepends `triage.digestTag` (`[fp:<hash>|<freshness>]`) when
 * available, even when private source-map symbolication did not run.
 */
export function buildPersistedCrashStack(triage, rawStack, maxLength = 6000) {
  const raw = rawStack === undefined || rawStack === null ? '' : String(rawStack);
  const baseStack = triage?.symbolication?.symbolicated
    ? String(triage.symbolication.symbolicatedStack || '')
    : raw;
  if (triage?.digestTag) {
    const combined = baseStack ? `${triage.digestTag}\n${baseStack}` : triage.digestTag;
    return combined.slice(0, maxLength);
  }
  return raw ? raw.slice(0, maxLength) : null;
}

/**
 * Full fail-open crash enrichment pipeline:
 *   1. Stable crash signature + SHA-256 fingerprint
 *   2. Stale-bundle vs active-regression classification
 *   3. Private server-side source-map symbolication (when configured)
 */
export function enrichClientCrash(payload = {}, options = {}) {
  try {
    const signature = normalizeCrashSignature({
      route: payload.route || payload.url || '/',
      errorName: payload.errorName || payload.error_name || 'Error',
      message: payload.message || '',
      stack: payload.stack || '',
      componentStack: payload.componentStack || payload.component_stack || '',
    });

    const freshness = classifyCrashFreshness({
      clientSha: payload.clientSha || payload.client_sha || payload.buildSha || payload.build_sha || '',
      buildId: payload.buildId || payload.build_id || '',
      serverSha: options.serverSha,
      knownFixedShas: options.knownFixedShas,
      fingerprint: signature.fingerprint,
      knownFixedFingerprints: options.knownFixedFingerprints,
    });

    const symbolication = symbolicateStackTrace(payload.stack || '', {
      sourceMapDir: options.sourceMapDir,
      mapLoader: options.mapLoader,
      maxFrames: options.maxFrames,
    });

    return {
      ok: true,
      fingerprint: signature.fingerprint,
      signature,
      freshness,
      symbolication,
      digestTag: `[fp:${signature.fingerprint}|${freshness.status}]`,
    };
  } catch {
    return {
      ok: false,
      fingerprint: 'enrichment_error',
      signature: null,
      freshness: {
        status: 'active_regression',
        stale: false,
        reason: 'enrichment_fallback',
        clientSha: null,
        serverSha: null,
      },
      symbolication: {
        symbolicated: false,
        matchedFrames: 0,
        frames: [],
        symbolicatedStack: String(payload?.stack || ''),
      },
      digestTag: '[fp:enrichment_error|active_regression]',
    };
  }
}
