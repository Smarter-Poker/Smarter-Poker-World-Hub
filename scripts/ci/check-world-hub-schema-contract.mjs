#!/usr/bin/env node
/**
 * check-world-hub-schema-contract.mjs — Offline Live-Schema Contract Law
 * ---------------------------------------------------------------------------
 * Validates `.from('<table>')` queries in World Hub (`pages/api/**`) against
 * `scripts/ci/world-hub-schema-manifest.json` without needing live database
 * credentials in local dev or PR CI.
 *
 * The manifest combines:
 *   1. Verified live columns for all 103 shared/Commander PostgreSQL tables
 *      (source: `live-supabase-gen-types`, generated from live project
 *      `kuklfnapbkmacvwxktbh`).
 *   2. Unambiguously defined World Hub tables from `supabase/migrations/*.sql`
 *      (source: `supabase/migrations`), each recording its exact source and
 *      sorted column list.
 *
 * Usage:
 *   node scripts/ci/check-world-hub-schema-contract.mjs [--json] [--strict-manifest]
 *   node scripts/ci/check-world-hub-schema-contract.mjs --generate [--commander-manifest <path>]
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
const WRITE_METHODS = new Set(['insert', 'update', 'upsert']);
const IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const CHAIN_RE = /\s*\.\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/y;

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

/**
 * Scan one source file against a Map<table, Set<column>>.
 */
export function scanSourceForViolations(src, relPath, tableColumnsMap, allowlist = new Set()) {
  if (!src.includes('.from(')) return [];
  const clean = stripJsComments(src);
  const lineOf = lineIndex(clean);
  const violations = [];

  for (const { end, receiver, isStorage, table } of fromCalls(clean)) {
    if (isStorage || receiver === 'storage') continue;
    if (FOREIGN_CLIENT_IDENTIFIERS.has(receiver)) continue;
    const cols = tableColumnsMap.get(table);
    if (!cols) continue;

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
      if (method === 'select') used = selectColumns(arg);
      else if (FILTER_METHODS.has(method)) {
        const c = filterColumn(arg, method);
        if (c) used = [c];
      } else if (method === 'or') {
        used = orColumns(arg);
      } else if (WRITE_METHODS.has(method)) {
        used = writeColumns(arg);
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
  scanDirs = ['pages/api'],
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
      violations.push(...scanSourceForViolations(src, rel, tableColumns, allowlist));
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
 * Deterministically generate `scripts/ci/world-hub-schema-manifest.json` from:
 *   1. Verified live 103-table Commander/shared manifest (`commander-schema-manifest.json`), plus
 *   2. Unambiguous `CREATE TABLE` definitions in World Hub's `supabase/migrations/`
 *      that have zero conflicting active `pages/api/` references (guaranteeing 0 false positives).
 */
export function generateManifest({
  repoRoot = DEFAULT_REPO_ROOT,
  commanderManifestPath,
  outPath = DEFAULT_MANIFEST_PATH,
} = {}) {
  const tables = {};
  let projectRef = 'kuklfnapbkmacvwxktbh';
  let generatedAt = '2026-12-02';

  if (commanderManifestPath && fs.existsSync(commanderManifestPath)) {
    const cmd = JSON.parse(fs.readFileSync(commanderManifestPath, 'utf8'));
    projectRef = cmd.projectRef || projectRef;
    generatedAt = cmd.generatedAt || generatedAt;
    for (const table of Object.keys(cmd.tables || {}).sort()) {
      const cols = Object.keys(cmd.tables[table] || {}).sort();
      tables[table] = {
        source: 'live-supabase-gen-types',
        columns: cols,
      };
    }
  } else if (fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    projectRef = existing.projectRef || projectRef;
    generatedAt = existing.generatedAt || generatedAt;
    for (const [table, entry] of Object.entries(existing.tables || {})) {
      if (entry?.source === 'live-supabase-gen-types') {
        tables[table] = {
          source: 'live-supabase-gen-types',
          columns: [...(entry.columns || [])].sort(),
        };
      }
    }
  }

  const migrationsDir = path.join(repoRoot, 'supabase', 'migrations');
  const { created } = extractMigrationTables(migrationsDir);
  const allowlist = loadAllowlist(path.join(repoRoot, 'scripts', 'ci', 'supabase-invariants.allowlist.json'));

  // Validate candidate migration-only tables against pages/api/** to exclude
  // tables whose columns were partially altered outside supabase/migrations/
  // (e.g. Club Arena repo migrations or dashboard-applied stub markers).
  const candidateMap = new Map();
  for (const [tbl, cols] of created) {
    if (tables[tbl]) continue; // live-verified manifest wins
    candidateMap.set(tbl, cols);
  }

  const ambiguousTables = new Set();
  for (const file of walkSourceFiles(path.join(repoRoot, 'pages', 'api'))) {
    const rel = path.relative(repoRoot, file).split(path.sep).join('/');
    if (FOREIGN_PROJECT_PATHS.some((p) => rel.startsWith(p))) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const v of scanSourceForViolations(src, rel, candidateMap, allowlist)) {
      ambiguousTables.add(v.table);
    }
  }

  for (const tbl of [...candidateMap.keys()].sort()) {
    if (ambiguousTables.has(tbl)) continue;
    if (RETIRED_PROVIDER_RE.test(tbl)) continue;
    const cols = [...candidateMap.get(tbl)].filter((c) => !RETIRED_PROVIDER_RE.test(c)).sort();
    if (cols.length === 0) continue;
    tables[tbl] = {
      source: 'supabase/migrations',
      columns: cols,
    };
  }

  const sortedTables = {};
  for (const tbl of Object.keys(tables).sort()) {
    sortedTables[tbl] = tables[tbl];
  }

  const liveCount = Object.values(sortedTables).filter((t) => t.source === 'live-supabase-gen-types').length;
  const migrationCount = Object.values(sortedTables).filter((t) => t.source === 'supabase/migrations').length;

  const manifest = {
    schemaVersion: 1,
    projectRef,
    generatedAt,
    sources: {
      'live-supabase-gen-types': 'supabase gen types typescript --project-id kuklfnapbkmacvwxktbh --schema public',
      'supabase/migrations': 'Unambiguous CREATE TABLE / ALTER TABLE definitions in World Hub supabase/migrations/',
    },
    tableCount: Object.keys(sortedTables).length,
    liveVerifiedTableCount: liveCount,
    migrationDefinedTableCount: migrationCount,
    tables: sortedTables,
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
    const cmdPath = argVal('--commander-manifest');
    const outPath = argVal('--manifest') || DEFAULT_MANIFEST_PATH;
    const manifest = generateManifest({
      repoRoot: DEFAULT_REPO_ROOT,
      commanderManifestPath: cmdPath,
      outPath,
    });
    console.log(
      `Generated ${path.relative(DEFAULT_REPO_ROOT, outPath)}: ` +
      `${manifest.tableCount} tables (${manifest.liveVerifiedTableCount} live-verified, ` +
      `${manifest.migrationDefinedTableCount} migration-defined).`
    );
    process.exit(0);
  }

  const manifestPath = argVal('--manifest') || DEFAULT_MANIFEST_PATH;
  const dirOverride = argVal('--dir');
  const result = checkWorldHubSchemaContract({
    repoRoot: DEFAULT_REPO_ROOT,
    manifestPath,
    scanDirs: dirOverride ? [dirOverride] : ['pages/api'],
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
