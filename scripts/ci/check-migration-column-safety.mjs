#!/usr/bin/env node
/**
 * check-migration-column-safety.mjs — Expand-and-Contract Migration Safety Gate
 * -----------------------------------------------------------------------------
 * Prevents zero-downtime deployment breakage caused by dropping, renaming, or
 * narrowing a database column while active API routes under `pages/api/` still
 * reference `table.column`.
 *
 * Inspects changed SQL migrations (against a base git ref) or explicit
 * `--file <path>` migration files for destructive column operations:
 *   - `ALTER TABLE <table> DROP COLUMN <col>`
 *   - `ALTER TABLE <table> RENAME COLUMN <old> TO <new>`
 *   - Narrowing `ALTER TABLE <table> ALTER COLUMN <col> [SET DATA] TYPE <type>`
 *
 * Fails if any active route under `pages/api/` still references `table.column`,
 * unless the migration carries a non-empty `-- column-drop-verified-unused:`
 * annotation covering that column (or zero active references exist).
 *
 * Usage:
 *   node scripts/ci/check-migration-column-safety.mjs [--base origin/main] [--json]
 *   node scripts/ci/check-migration-column-safety.mjs --file supabase/migrations/foo.sql [--scan-dir pages/api]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromCalls, lineIndex } from './lib/from-calls.mjs';
import { selectColumns } from './lib/phantom-column-select-parser.mjs';
import { writeColumns } from './lib/phantom-column-write-parser.mjs';
import { stripJsComments, stripSqlComments } from './check-world-hub-schema-contract.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

const EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs']);
const FOREIGN_PROJECT_PATHS = ['pages/api/mlb/'];
const FOREIGN_CLIENT_IDENTIFIERS = new Set(['mlbDb', 'mlbSupabase', 'mlbdb']);
const FILTER_METHODS = new Set([
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in',
  'contains', 'containedBy', 'order', 'not',
]);
const WRITE_METHODS = new Set(['insert', 'update', 'upsert']);
const IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const CHAIN_RE = /\s*\.\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/y;

// Clearly widening target types that do not narrow existing data or contracts.
const WIDENING_TYPES = new Set([
  'text',
  'bigint',
  'int8',
  'double precision',
  'float8',
  'timestamptz',
  'timestamp with time zone',
  'jsonb',
  'numeric',
  'decimal',
]);

function normalizeTypeSpec(raw) {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\bUSING\b[\s\S]*$/i, '')
    .replace(/\bCOLLATE\b[\s\S]*$/i, '')
    .trim()
    .toLowerCase();
}

export function isNarrowingType(typeSpec) {
  const norm = normalizeTypeSpec(typeSpec);
  if (!norm) return false;
  if (WIDENING_TYPES.has(norm)) return false;
  return true;
}

/**
 * Extract `-- column-drop-verified-unused:` annotations from raw SQL.
 * Returns `{ blanket: boolean, columns: Set<string> }`.
 */
export function parseVerifiedUnusedAnnotations(rawSql) {
  const columns = new Set();
  let blanket = false;
  for (const line of rawSql.split('\n')) {
    const m = line.match(/--\s*column-drop-verified-unused:\s*(.*)$/i);
    if (!m) continue;
    const rest = m[1].trim();
    if (!rest) continue; // empty annotation with no explanation is ignored
    const refs = [...rest.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g)];
    if (refs.length > 0) {
      for (const r of refs) {
        columns.add(`${r[1].toLowerCase()}.${r[2].toLowerCase()}`);
      }
    } else {
      blanket = true;
    }
  }
  return { blanket, columns };
}

/**
 * Parse destructive column operations from a single SQL migration string.
 * Returns an array of `{ kind, table, column, detail }`.
 */
export function extractDestructiveColumnOps(rawSql) {
  const sql = stripSqlComments(rawSql);
  const ops = [];
  const alterRe = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+([^;]+);/gi;
  let m;

  while ((m = alterRe.exec(sql)) !== null) {
    const table = m[1].toLowerCase();
    const clause = m[2];

    // 1. DROP COLUMN [IF EXISTS] col
    for (const dm of clause.matchAll(/\bDROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi)) {
      ops.push({
        kind: 'drop_column',
        table,
        column: dm[1].toLowerCase(),
        detail: `DROP COLUMN ${dm[1]}`,
      });
    }

    // 2. RENAME COLUMN old_col TO new_col
    for (const rm of clause.matchAll(/\bRENAME\s+COLUMN\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+TO\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi)) {
      ops.push({
        kind: 'rename_column',
        table,
        column: rm[1].toLowerCase(),
        detail: `RENAME COLUMN ${rm[1]} TO ${rm[2]}`,
      });
    }

    // 3. Narrowing ALTER [COLUMN] col [SET DATA] TYPE <new_type>
    //    Parenthesis-aware match preserves parameterized types containing commas
    //    (e.g. `numeric(10, 2)` or `decimal(8,2)`) without truncating at the comma.
    for (const tm of clause.matchAll(/\bALTER\s+(?:COLUMN\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+(?:SET\s+DATA\s+)?TYPE\s+((?:[^,(]|\([^)]*\))+?)(?=(?:,|\s*$))/gi)) {
      const col = tm[1].toLowerCase();
      const targetType = normalizeTypeSpec(tm[2]);
      if (isNarrowingType(targetType)) {
        ops.push({
          kind: 'narrow_column_type',
          table,
          column: col,
          detail: `ALTER COLUMN ${tm[1]} TYPE ${targetType}`,
        });
      }
    }
  }

  return ops;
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

/**
 * Find every reference to any `table.column` in `targetKeys` (Set<"table.column">)
 * under `scanDirs`. Returns Map<"table.column", Array<"relFile:line">>.
 */
export function findActiveColumnReferences(repoRoot, scanDirs, targetKeys) {
  const refs = new Map();
  if (targetKeys.size === 0) return refs;

  const targetTables = new Set();
  for (const key of targetKeys) {
    targetTables.add(key.split('.')[0]);
  }

  const embedTablePattern = [...targetTables]
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const embedRe = new RegExp(`\\b(${embedTablePattern})(?::[a-zA-Z0-9_!]+)?\\s*\\(([^()]+)\\)`, 'g');

  for (const dir of scanDirs) {
    const absDir = path.isAbsolute(dir) ? dir : path.join(repoRoot, dir);
    for (const file of walkSourceFiles(absDir)) {
      const rel = path.relative(repoRoot, file).split(path.sep).join('/');
      if (FOREIGN_PROJECT_PATHS.some((p) => rel.startsWith(p))) continue;
      let src;
      try { src = fs.readFileSync(file, 'utf8'); } catch { continue; }
      if (!src.includes('.from(')) continue;

      const clean = stripJsComments(src);
      const lineOf = lineIndex(clean);

      for (const { end, receiver, isStorage, table } of fromCalls(clean)) {
        if (isStorage || receiver === 'storage') continue;
        if (FOREIGN_CLIENT_IDENTIFIERS.has(receiver)) continue;
        const tblLower = table.toLowerCase();
        if (!targetTables.has(tblLower)) continue;

        let pos = end;
        for (;;) {
          CHAIN_RE.lastIndex = pos;
          const cm = CHAIN_RE.exec(clean);
          if (!cm) break;
          const method = cm[1];
          const openIdx = pos + cm[0].length - 1;
          const [arg, endIdx] = balancedParens(clean, openIdx);
          if (arg == null) break;

          let cols = [];
          if (method === 'select') cols = selectColumns(arg);
          else if (FILTER_METHODS.has(method)) {
            const c = filterColumn(arg, method);
            if (c) cols = [c];
          } else if (method === 'or') {
            cols = orColumns(arg);
          } else if (WRITE_METHODS.has(method)) {
            cols = writeColumns(arg);
          }

          for (const col of cols) {
            const key = `${tblLower}.${col.toLowerCase()}`;
            if (targetKeys.has(key)) {
              if (!refs.has(key)) refs.set(key, []);
              refs.get(key).push(`${rel}:${lineOf(pos)}`);
            }
          }
          pos = endIdx + 1;
        }
      }

      // Also catch embedded relation selects referencing a dropped column
      embedRe.lastIndex = 0;
      let em;
      while ((em = embedRe.exec(clean)) !== null) {
        const tblLower = em[1].toLowerCase();
        const body = em[2];
        if (/SELECT|FROM|WHERE|VALUES|=>|function|\breturn\b/.test(body)) continue;
        for (const part of body.split(',')) {
          let col = part.trim().replace(/\s*::\s*[a-zA-Z_][a-zA-Z0-9_]*$/, '').trim();
          if (col.includes(':')) col = col.split(':').pop().trim();
          if (!IDENT.test(col)) continue;
          const key = `${tblLower}.${col.toLowerCase()}`;
          if (targetKeys.has(key)) {
            if (!refs.has(key)) refs.set(key, []);
            refs.get(key).push(`${rel}:${lineOf(em.index)}`);
          }
        }
      }
    }
  }

  return refs;
}

export function listChangedMigrationFiles(repoRoot, baseRef = 'origin/main') {
  let out;
  try {
    out = execFileSync(
      'git',
      ['diff', '--name-only', '--diff-filter=AM', `${baseRef}...HEAD`, '--', 'supabase/migrations'],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim();
  } catch (err) {
    // Fail closed: never report 0 migrations checked when git diff cannot resolve baseRef.
    const stderr = err?.stderr ? String(err.stderr).trim() : (err?.message || String(err));
    throw new Error(`Failed to diff supabase/migrations against ${baseRef}: ${stderr}`);
  }
  if (!out) return [];
  return out
    .split('\n')
    .map((f) => f.trim())
    .filter((f) => f.endsWith('.sql'))
    .map((f) => path.resolve(repoRoot, f))
    .filter((f) => fs.existsSync(f));
}

export function checkMigrationColumnSafety({
  repoRoot = DEFAULT_REPO_ROOT,
  files = [],
  scanDirs = ['pages/api'],
} = {}) {
  const pendingOps = [];
  const targetKeys = new Set();
  const annotated = [];

  for (const filePath of files) {
    const absPath = path.isAbsolute(filePath) ? filePath : path.resolve(repoRoot, filePath);
    const relPath = path.relative(repoRoot, absPath).split(path.sep).join('/');
    const rawSql = fs.readFileSync(absPath, 'utf8');
    const ops = extractDestructiveColumnOps(rawSql);
    if (ops.length === 0) continue;

    const overrides = parseVerifiedUnusedAnnotations(rawSql);
    for (const op of ops) {
      const key = `${op.table}.${op.column}`;
      if (overrides.blanket || overrides.columns.has(key)) {
        annotated.push({ migration: relPath, ...op, key });
        continue;
      }
      pendingOps.push({ migration: relPath, ...op, key });
      targetKeys.add(key);
    }
  }

  const activeRefs = findActiveColumnReferences(repoRoot, scanDirs, targetKeys);
  const violations = [];

  for (const op of pendingOps) {
    const sites = activeRefs.get(op.key) || [];
    if (sites.length > 0) {
      violations.push({
        migration: op.migration,
        kind: op.kind,
        table: op.table,
        column: op.column,
        detail: op.detail,
        sites: [...new Set(sites)],
      });
    }
  }

  return {
    ok: violations.length === 0,
    checkedMigrations: files.length,
    destructiveOpsFound: pendingOps.length + annotated.length,
    annotatedCount: annotated.length,
    violations,
  };
}

// ─── CLI Entry Point ──────────────────────────────────────────────────────────
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');

  const explicitFiles = [];
  const scanDirs = [];
  let baseRef = 'origin/main';

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--file' && i + 1 < args.length) {
      explicitFiles.push(args[++i]);
    } else if (args[i] === '--base' && i + 1 < args.length) {
      baseRef = args[++i];
    } else if (args[i] === '--scan-dir' && i + 1 < args.length) {
      scanDirs.push(args[++i]);
    }
  }

  const filesToCheck = explicitFiles.length > 0
    ? explicitFiles
    : listChangedMigrationFiles(DEFAULT_REPO_ROOT, baseRef);

  const result = checkMigrationColumnSafety({
    repoRoot: DEFAULT_REPO_ROOT,
    files: filesToCheck,
    scanDirs: scanDirs.length > 0 ? scanDirs : ['pages/api'],
  });

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(
      `check-migration-column-safety: OK (${result.checkedMigrations} migration(s) checked, ` +
      `${result.destructiveOpsFound} destructive op(s), 0 unsafe references)`
    );
  } else {
    console.error(
      `check-migration-column-safety: FAIL (${result.violations.length} unsafe column change(s) still referenced under pages/api):`
    );
    for (const v of result.violations) {
      console.error(`  - ${v.migration}: ${v.detail} on ${v.table}.${v.column}`);
      console.error(`    Referenced by: ${v.sites.slice(0, 5).join(', ')}`);
      console.error(
        `    Fix: remove API references first (expand-and-contract), or annotate ` +
        `\`-- column-drop-verified-unused: ${v.table}.${v.column} <reason>\` after confirming unused.`
      );
    }
  }

  process.exit(result.ok ? 0 : 1);
}
