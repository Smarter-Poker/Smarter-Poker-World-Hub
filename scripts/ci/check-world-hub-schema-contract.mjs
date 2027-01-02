#!/usr/bin/env node
/**
 * check-world-hub-schema-contract.mjs — Offline Live-Schema Contract Law
 * ---------------------------------------------------------------------------
 * Validates `.from('<table>')` queries in World Hub (`pages`, `src`, `lib`) against
 * `scripts/ci/world-hub-schema-manifest.json` without needing live database
 * credentials in local dev or PR CI.
 *
 * The manifest is a copy of the live schema, for every table the app names.
 *
 * 2026-12-26: this read `pages/api` only, skipped any table the manifest did not
 * list, and took other tables' columns from migration files that had never been
 * installed as written. Reporting a player, saving an article, following from the
 * Friends page, the Training replay, the Tilt Journal and the Opponent Profiler
 * each asked for a column that does not exist, and all of it passed. It now reads
 * every app folder, refuses a table it does not know, and follows a column list or
 * a row held in a constant.
 *
 * Refreshing the manifest: save the result of
 *   SELECT json_object_agg(table_name, cols) FROM (SELECT table_name,
 *     json_agg(column_name ORDER BY column_name) cols FROM information_schema.columns
 *     WHERE table_schema = 'public' GROUP BY 1) t
 *
 * Usage:
 *   node scripts/ci/check-world-hub-schema-contract.mjs [--json] [--strict-manifest]
 *   node scripts/ci/check-world-hub-schema-contract.mjs --generate --live-schema <file>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromCalls, lineIndex } from './lib/from-calls.mjs';
import { selectColumns } from './lib/phantom-column-select-parser.mjs';
import { writeColumns } from './lib/phantom-column-write-parser.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');
export const DEFAULT_MANIFEST_PATH = path.join(DEFAULT_REPO_ROOT, 'scripts', 'ci', 'world-hub-schema-manifest.json');
export const DEFAULT_ALLOWLIST_PATH = path.join(DEFAULT_REPO_ROOT, 'scripts', 'ci', 'supabase-invariants.allowlist.json');

const EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs']);
const FOREIGN_PROJECT_PATHS = ['pages/api/mlb/', 'src/lib/mlb_data', 'src/lib/mlb_cached_data'];
const FOREIGN_CLIENT_IDENTIFIERS = new Set(['mlbDb', 'mlbSupabase', 'mlbdb']);

const FILTER_METHODS = new Set([
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in',
  'contains', 'containedBy', 'order', 'not',
]);
const LIVE_SOURCE = 'live-supabase-gen-types';
const WRITE_METHODS = new Set(['insert', 'update', 'upsert']);
const IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export const APP_SCAN_DIRS = Object.freeze(['pages', 'src', 'lib']);
// `(supabase.from('x') as any).insert(` closes a cast before the chain goes on.
const CHAIN_RE = /(?:\s*as\s+any\s*\))?\s*\.\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/y;

/** The text of the nearest string constant `name` above the call, else the file's first. */
function constantText(src, name, before) {
  const re = new RegExp(`\\b(?:const|let)\\s+${name}\\s*=\\s*(['"\`])((?:(?!\\1)[\\s\\S])*)\\1`, 'g');
  let found = null;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (found !== null && m.index > before) break;
    found = m[2];
  }
  return found && !found.includes('${') ? found : null;
}

/** The nearest `const name = {...}` above the call: a row built before it is written. */
function rowConstant(src, name, before) {
  const re = new RegExp(`\\b(?:const|let)\\s+${name}\\s*(?::[^=\\n]+)?=\\s*(?=\\{)`, 'g');
  let last = -1;
  for (let m = re.exec(src); m && m.index < before; m = re.exec(src)) last = m.index + m[0].length;
  return last < 0 ? null : src.slice(last, before);
}

const SQL_KEYWORDS = new Set([
  'constraint', 'primary', 'foreign', 'unique', 'check', 'exclude', 'like',
  'inherits', 'generated', 'partition', 'tablespace', 'with', 'using',
  'deferrable', 'not', 'null',
]);
// Retired external error-telemetry provider tables/columns from immutable
// historical migrations must never be copied into tracked manifest files
// (enforced by __tests__/retired-error-provider.test.mjs).
const RETIRED_PROVIDER_RE = new RegExp(`(^|[^a-z])${['sen', 'try'].join('')}`, 'i');

export function stripJsComments(src) {
  let out = '';
  let mode = 'code';
  for (let i = 0; i < src.length;) {
    const c = src[i];
    const d = src[i + 1];
    if (mode === 'code') {
      if (c === '/' && d === '/') { mode = 'line'; i += 2; continue; }
      if (c === '/' && d === '*') { mode = 'block'; i += 2; continue; }
      if (c === "'") mode = 'sq';
      else if (c === '"') mode = 'dq';
      else if (c === '`') mode = 'tpl';
      out += c; i += 1; continue;
    }
    if (mode === 'line') { if (c === '\n') { mode = 'code'; out += c; } i += 1; continue; }
    if (mode === 'block') { if (c === '*' && d === '/') { mode = 'code'; i += 2; continue; } if (c === '\n') out += c; i += 1; continue; }
    if (c === '\\') { out += c + (d === undefined ? '' : d); i += 2; continue; }
    if ((mode === 'sq' && c === "'") || (mode === 'dq' && c === '"') || (mode === 'tpl' && c === '`')) mode = 'code';
    out += c; i += 1;
  }
  return out;
}

function balancedParens(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    const c = src[i];
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return [src.slice(openIdx + 1, i), i];
    }
  }
  return [null, -1];
}

function filterColumn(arg, method) {
  const m = arg.match(/^\s*['"]([^'"]+)['"]/);
  if (!m) return null;
  if (method === 'order' && /foreignTable|referencedTable/.test(arg)) return null;
  const col = m[1];
  if (col.includes('.') || col.includes('->') || col.includes('(')) return null;
  return IDENT.test(col) ? col : null;
}

function orColumns(arg) {
  const m = arg.match(/^\s*['"`]([\s\S]*?)['"`]/);
  if (!m) return [];
  const cols = [];
  for (const pred of m[1].split(',')) {
    const pm = pred.trim().match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.(?:eq|neq|gt|gte|lt|lte|like|ilike|is|in|cs|cd|ov)\./);
    if (pm) cols.push(pm[1]);
  }
  return cols;
}

function walkSourceFiles(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', '.next', '.git', 'dist', 'build'].includes(e.name)) continue;
      walkSourceFiles(p, out);
    } else if (EXTS.has(path.extname(e.name))) {
      out.push(p);
    }
  }
  return out;
}

export function stripSqlComments(sql) {
  return sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Parse unambiguous CREATE TABLE + ALTER TABLE ADD/DROP/RENAME COLUMN statements
 * from SQL migration files in chronological filename order.
 */
export function extractMigrationTables(migrationsDir, { afterTimestamp = null } = {}) {
  let files;
  try {
    files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  } catch {
    return { created: new Map(), added: new Map(), dropped: new Map() };
  }

  const created = new Map();
  const added = new Map();
  const dropped = new Map();

  for (const file of files) {
    if (afterTimestamp) {
      const tsMatch = file.match(/^(\d{8,14})/);
      if (!tsMatch || tsMatch[1].slice(0, afterTimestamp.length) <= afterTimestamp) continue;
    }
    const raw = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const sql = stripSqlComments(raw);

    const createRe = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(/gi;
    let m;
    while ((m = createRe.exec(sql)) !== null) {
      const tbl = m[1].toLowerCase();
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < sql.length && depth > 0) {
        const ch = sql[i];
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          depth -= 1;
          if (depth === 0) break;
        }
        i += 1;
      }
      if (depth !== 0) continue;
      const body = sql.slice(start, i);
      const cols = created.get(tbl) || new Set();
      let d = 0;
      let segStart = 0;
      let inQ = null;
      for (let j = 0; j <= body.length; j += 1) {
        const ch = body[j];
        if (inQ) {
          if (ch === inQ) inQ = null;
          continue;
        }
        if (ch === "'") { inQ = ch; continue; }
        if (ch === '(') d += 1;
        else if (ch === ')') d -= 1;
        if ((ch === ',' && d === 0) || j === body.length) {
          const seg = body.slice(segStart, j).trim();
          segStart = j + 1;
          const cm = seg.match(/^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+[a-zA-Z]/);
          if (cm && !SQL_KEYWORDS.has(cm[1].toLowerCase())) {
            cols.add(cm[1].toLowerCase());
          }
        }
      }
      if (cols.size > 0) created.set(tbl, cols);
    }

    const alterRe = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+([^;]+);/gi;
    while ((m = alterRe.exec(sql)) !== null) {
      const tbl = m[1].toLowerCase();
      const clause = m[2];
      for (const am of clause.matchAll(/\bADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+[a-zA-Z]/gi)) {
        const col = am[1].toLowerCase();
        if (!SQL_KEYWORDS.has(col)) {
          if (!added.has(tbl)) added.set(tbl, new Set());
          added.get(tbl).add(col);
          if (created.has(tbl)) created.get(tbl).add(col);
        }
      }
      for (const rm of clause.matchAll(/\bRENAME\s+COLUMN\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+TO\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi)) {
        const oldCol = rm[1].toLowerCase();
        const newCol = rm[2].toLowerCase();
        if (!dropped.has(tbl)) dropped.set(tbl, new Set());
        dropped.get(tbl).add(oldCol);
        if (!added.has(tbl)) added.set(tbl, new Set());
        added.get(tbl).add(newCol);
        if (created.has(tbl)) {
          created.get(tbl).delete(oldCol);
          created.get(tbl).add(newCol);
        }
      }
      for (const dm of clause.matchAll(/\bDROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi)) {
        const col = dm[1].toLowerCase();
        if (!dropped.has(tbl)) dropped.set(tbl, new Set());
        dropped.get(tbl).add(col);
        if (created.has(tbl)) created.get(tbl).delete(col);
      }
    }
  }

  return { created, added, dropped };
}

/** What a PostgREST address may carry that is not a column. */
const REST_PARAMS = new Set(['select', 'order', 'limit', 'offset', 'or', 'and', 'not', 'on_conflict', 'columns']);

/** The rest of an address literal from `at`, with every `${...}` written as `*`. */
function addressText(src, at) {
  let out = '';
  for (let i = at; i < src.length; i += 1) {
    if (src[i] === '$' && src[i + 1] === '{') {
      let depth = 0;
      for (i += 1; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}' && (depth -= 1) === 0) break;
      }
      out += '*';
    } else if (/['"`\s]/.test(src[i])) break;
    else out += src[i];
  }
  return out;
}

/**
 * The tables and columns an address names by hand: `/rest/v1/<table>?select=a,b&c=eq.1`.
 *
 * 2027-01-02: only `.from()` was read, so the event flyer asked growth_live_clocks
 * for `small_blind` and `big_blind`, which it has never had. The database refused the
 * whole read, the refusal was taken for "no such table code", and every home game
 * flyer was drawn with the standard title instead of its own.
 */
export function restAddressReads(clean) {
  const reads = [];
  for (const m of clean.matchAll(/\/rest\/v1\/([a-z_][a-z0-9_]*)(?=[?'"`])/g)) {
    const end = m.index + m[0].length;
    const columns = new Set();
    if (clean[end] === '?') {
      for (const pair of addressText(clean, end + 1).split('&')) {
        const [key, value = ''] = [pair.split('=')[0], pair.slice(pair.indexOf('=') + 1)];
        if (key === 'select') selectColumns(`'${value}'`).forEach((c) => columns.add(c));
        else if (key === 'order') value.split(',').forEach((c) => columns.add(c.split('.')[0]));
        else if (key === 'or' || key === 'and') orColumns(`'${value.replace(/^\(|\)$/g, '')}'`).forEach((c) => columns.add(c));
        else if (!REST_PARAMS.has(key)) columns.add(key);
      }
    }
    reads.push({ index: m.index, table: m[1], columns: [...columns].filter((c) => IDENT.test(c)) });
  }
  return reads;
}

/**
 * Scan one source file against a Map<table, Set<column>>.
 */
export function scanSourceForViolations(src, relPath, tableColumnsMap, allowlist = new Set(), { reportUnknownTables = false } = {}) {
  if (!src.includes('.from(') && !src.includes('/rest/v1/')) return [];
  const clean = stripJsComments(src);
  const lineOf = lineIndex(clean);
  const violations = [];

  for (const { index, table, columns } of restAddressReads(clean)) {
    const cols = tableColumnsMap.get(table);
    const missing = cols ? columns.filter((c) => !cols.has(c)) : reportUnknownTables ? ['*'] : [];
    for (const column of missing) {
      const key = `${table}.${column}`;
      if (!allowlist.has(key)) violations.push({ file: relPath, line: lineOf(index), method: 'address', table, column, key });
    }
  }

  for (const { end, receiver, isStorage, table } of fromCalls(clean)) {
    if (isStorage || receiver === 'storage') continue;
    if (FOREIGN_CLIENT_IDENTIFIERS.has(receiver)) continue;
    const cols = tableColumnsMap.get(table);
    if (!cols) {
      if (reportUnknownTables) {
        violations.push({ file: relPath, line: lineOf(end), method: 'from', table, column: '*', key: `${table}.*` });
      }
      continue;
    }

    let pos = end;
    for (;;) {
      CHAIN_RE.lastIndex = pos;
      const cm = CHAIN_RE.exec(clean);
      if (!cm) break;
      const method = cm[1];
      const openIdx = pos + cm[0].length - 1;
      const [arg, endIdx] = balancedParens(clean, openIdx);
      if (arg == null) break;

      let used = [];
      if (method === 'select') {
        const named = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:,|$)/.exec(arg);
        const text = named && constantText(clean, named[1], pos);
        used = selectColumns(text ? `'${text}'` : arg);
      }
      else if (FILTER_METHODS.has(method)) {
        const c = filterColumn(arg, method);
        if (c) used = [c];
      } else if (method === 'or') {
        used = orColumns(arg);
      } else if (WRITE_METHODS.has(method)) {
        const named = /^\s*\[?\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:,|\]|$)/.exec(arg);
        used = writeColumns((named && rowConstant(clean, named[1], pos)) || arg);
      }

      for (const col of used) {
        const key = `${table}.${col}`;
        if (!cols.has(col) && !allowlist.has(key)) {
          violations.push({
            file: relPath,
            line: lineOf(pos),
            method,
            table,
            column: col,
            key,
          });
        }
      }
      pos = endIdx + 1;
    }
  }

  return violations;
}

export function loadManifest(manifestPath = DEFAULT_MANIFEST_PATH) {
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const tableColumns = new Map();
  const tableSources = new Map();
  for (const [table, entry] of Object.entries(raw.tables || {})) {
    const colList = Array.isArray(entry)
      ? entry
      : Array.isArray(entry?.columns)
        ? entry.columns
        : Object.keys(entry || {});
    tableColumns.set(table, new Set(colList));
    tableSources.set(table, entry?.source || 'unknown');
  }
  return { raw, tableColumns, tableSources };
}

function loadAllowlist(allowlistPath) {
  try {
    const j = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
    return new Set(Object.keys(j.phantom_columns || {}));
  } catch {
    return new Set();
  }
}

export function checkWorldHubSchemaContract({
  repoRoot = DEFAULT_REPO_ROOT,
  manifestPath = DEFAULT_MANIFEST_PATH,
  scanDirs = APP_SCAN_DIRS,
  allowlistPath = DEFAULT_ALLOWLIST_PATH,
  strictManifest = false,
} = {}) {
  const { raw, tableColumns, tableSources } = loadManifest(manifestPath);
  const allowlist = loadAllowlist(allowlistPath);

  // Unless --strict-manifest is requested, overlay columns added by SQL migrations
  // newer than the manifest date (for live-verified tables) or any migration
  // ADD COLUMN (for migration-derived tables), so concurrent PRs adding a new
  // migration + API query never false-positive before manifest regeneration.
  if (!strictManifest) {
    const migrationsDir = path.join(repoRoot, 'supabase', 'migrations');
    const generatedDigits = String(raw.generatedAt || '').replace(/[^0-9]/g, '');
    const allMigs = extractMigrationTables(migrationsDir);
    const newerMigs = generatedDigits.length === 8
      ? extractMigrationTables(migrationsDir, { afterTimestamp: generatedDigits })
      : { added: new Map() };

    // A table this branch creates is known by its own migration.
    for (const [table, created] of (newerMigs.created || new Map())) {
      if (!tableColumns.has(table)) tableColumns.set(table, new Set(created));
    }
    for (const [table, cols] of tableColumns) {
      const src = tableSources.get(table);
      const overlay = src === 'live-supabase-gen-types'
        ? newerMigs.added.get(table)
        : allMigs.added.get(table);
      if (overlay) {
        for (const c of overlay) cols.add(c);
      }
    }
  }

  const violations = [];
  let scannedFiles = 0;
  for (const dir of scanDirs) {
    const absDir = path.isAbsolute(dir) ? dir : path.join(repoRoot, dir);
    for (const file of walkSourceFiles(absDir)) {
      const rel = path.relative(repoRoot, file).split(path.sep).join('/');
      if (FOREIGN_PROJECT_PATHS.some((p) => rel.startsWith(p))) continue;
      let src;
      try { src = fs.readFileSync(file, 'utf8'); } catch { continue; }
      scannedFiles += 1;
      violations.push(...scanSourceForViolations(src, rel, tableColumns, allowlist, { reportUnknownTables: true }));
    }
  }

  return {
    ok: violations.length === 0,
    scannedFiles,
    tableCount: tableColumns.size,
    violations,
  };
}

/**
 * Write the manifest from the live schema: every table the app names, plus every
 * table already listed that still exists. Nothing is taken from migration files,
 * which say what somebody meant to install.
 */
export function generateManifest({
  repoRoot = DEFAULT_REPO_ROOT,
  liveSchemaPath,
  outPath = DEFAULT_MANIFEST_PATH,
  generatedAt = new Date().toISOString().slice(0, 10),
} = {}) {
  const live = JSON.parse(fs.readFileSync(liveSchemaPath, 'utf8'));
  const wanted = new Set(fs.existsSync(outPath) ? Object.keys(loadManifest(outPath).raw.tables || {}) : []);
  for (const dir of APP_SCAN_DIRS) {
    for (const file of walkSourceFiles(path.join(repoRoot, dir))) {
      for (const call of fromCalls(stripJsComments(fs.readFileSync(file, 'utf8')))) {
        if (!call.isStorage && call.receiver !== 'storage') wanted.add(call.table);
      }
    }
  }
  const tables = {};
  for (const table of [...wanted].sort()) {
    if (!live[table] || RETIRED_PROVIDER_RE.test(table)) continue;
    const columns = live[table].filter((c) => !RETIRED_PROVIDER_RE.test(c)).sort();
    if (columns.length) tables[table] = { source: LIVE_SOURCE, columns };
  }
  const count = Object.keys(tables).length;
  const manifest = {
    schemaVersion: 1,
    projectRef: 'kuklfnapbkmacvwxktbh',
    generatedAt,
    sources: { [LIVE_SOURCE]: 'information_schema.columns of the live project, schema public' },
    tableCount: count,
    liveVerifiedTableCount: count,
    migrationDefinedTableCount: 0,
    tables,
  };
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

// ─── CLI Entry Point ──────────────────────────────────────────────────────────
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const strictManifest = args.includes('--strict-manifest');
  const doGenerate = args.includes('--generate');

  const argVal = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
  };

  if (doGenerate) {
    const liveSchemaPath = argVal('--live-schema');
    if (!liveSchemaPath) { console.error('--generate needs --live-schema <file> (see the header)'); process.exit(2); }
    const outPath = argVal('--manifest') || DEFAULT_MANIFEST_PATH;
    const manifest = generateManifest({ liveSchemaPath, outPath });
    console.log(
      `Generated ${path.relative(DEFAULT_REPO_ROOT, outPath)}: ` +
      `${manifest.tableCount} live tables.`
    );
    process.exit(0);
  }

  const manifestPath = argVal('--manifest') || DEFAULT_MANIFEST_PATH;
  const dirOverride = argVal('--dir');
  const result = checkWorldHubSchemaContract({
    repoRoot: DEFAULT_REPO_ROOT,
    manifestPath,
    scanDirs: dirOverride ? [dirOverride] : APP_SCAN_DIRS,
    strictManifest,
  });

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(
      `check-world-hub-schema-contract: OK (${result.scannedFiles} files scanned against ${result.tableCount} tables, 0 violations)`
    );
  } else {
    console.error(
      `check-world-hub-schema-contract: FAIL (${result.violations.length} phantom column reference(s) across ${result.scannedFiles} files):`
    );
    for (const v of result.violations) {
      console.error(`  - ${v.file}:${v.line} .${v.method}() references unknown column ${v.table}.${v.column}`);
    }
  }
  process.exit(result.ok ? 0 : 1);
}
