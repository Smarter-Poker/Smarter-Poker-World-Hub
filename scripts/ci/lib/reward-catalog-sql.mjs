/**
 * Replay diamond_reward_catalog writes from World Hub migrations.
 *
 * CHECK 9 compares the live table with diamondRewards.js. That comparison
 * cannot run until the row exists, and installing the row before the matching
 * config is on main is what made main disagree with production on 2026-12-27
 * (micro_task_streak_day, migration 20261227104558). This reader is the
 * source half: every catalog write a migration declares must already match
 * the config in the same tree, so a catalog row cannot be installed from a
 * change whose config does not describe it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CATALOG = /(?:public\.)?diamond_reward_catalog/i;

export function stripSqlComments(sql) {
    return String(sql)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/--[^\n]*/g, '');
}

function parseSqlValue(raw) {
    const text = String(raw).trim();
    if (/^null$/i.test(text)) return null;
    if (/^true$/i.test(text)) return true;
    if (/^false$/i.test(text)) return false;
    if (/^-?\d+$/.test(text)) return Number(text);
    const quoted = text.match(/^'((?:''|[^'])*)'$/);
    if (quoted) return quoted[1].replace(/''/g, "'");
    return text;
}

function splitTuples(valuesSql) {
    const tuples = [];
    let depth = 0;
    let current = '';
    let inString = false;
    for (let i = 0; i < valuesSql.length; i += 1) {
        const ch = valuesSql[i];
        if (ch === "'" && valuesSql[i - 1] !== '\\') inString = !inString;
        if (!inString && ch === '(') {
            depth += 1;
            if (depth === 1) {
                current = '';
                continue;
            }
        }
        if (!inString && ch === ')') {
            depth -= 1;
            if (depth === 0) {
                tuples.push(current);
                current = '';
                continue;
            }
        }
        if (depth >= 1) current += ch;
    }
    return tuples;
}

function splitFields(tuple) {
    const fields = [];
    let current = '';
    let inString = false;
    for (let i = 0; i < tuple.length; i += 1) {
        const ch = tuple[i];
        if (ch === "'" && tuple[i - 1] !== '\\') inString = !inString;
        if (!inString && ch === ',') {
            fields.push(parseSqlValue(current));
            current = '';
            continue;
        }
        current += ch;
    }
    if (current.trim()) fields.push(parseSqlValue(current));
    return fields;
}

function applyInsert(state, sql, file, problems) {
    const insertRe = /insert\s+into\s+(?:public\.)?diamond_reward_catalog\s*\(([^)]+)\)\s*values\s*([\s\S]*?)(?:on\s+conflict|;|$)/gi;
    let match;
    let found = 0;
    while ((match = insertRe.exec(sql))) {
        found += 1;
        const columns = match[1].split(',').map((col) => col.trim().toLowerCase());
        const keyIndex = columns.indexOf('action_key');
        if (keyIndex < 0) {
            problems.push(`${file}: diamond_reward_catalog INSERT has no action_key column`);
            continue;
        }
        for (const tuple of splitTuples(match[2])) {
            const values = splitFields(tuple);
            const key = values[keyIndex];
            if (typeof key !== 'string' || !key) {
                problems.push(`${file}: diamond_reward_catalog INSERT has an unreadable action_key`);
                continue;
            }
            const row = { ...(state.get(key) ?? { action_key: key }) };
            columns.forEach((column, index) => {
                if (column === 'updated_at') return;
                row[column] = values[index];
            });
            state.set(key, row);
        }
    }
    return found;
}

function applyUpdate(state, sql, file, problems) {
    const updateRe = /update\s+(?:public\.)?diamond_reward_catalog\s+set\s+([\s\S]*?)\s+where\s+([\s\S]*?)(?:;|$)/gi;
    let match;
    let found = 0;
    while ((match = updateRe.exec(sql))) {
        found += 1;
        const assignments = {};
        for (const part of match[1].split(',')) {
            const pair = part.trim().match(/^([a-z_]+)\s*=\s*(.+)$/i);
            if (!pair) continue;
            if (pair[1].toLowerCase() === 'updated_at') continue;
            assignments[pair[1].toLowerCase()] = parseSqlValue(pair[2]);
        }
        const where = match[2];
        const keys = [...where.matchAll(/'((?:''|[^'])*)'/g)].map((item) => item[1].replace(/''/g, "'"));
        if (!keys.length) {
            problems.push(`${file}: diamond_reward_catalog UPDATE has no readable action_key`);
            continue;
        }
        for (const key of keys) {
            const row = { ...(state.get(key) ?? { action_key: key }) };
            Object.assign(row, assignments);
            state.set(key, row);
        }
    }
    return found;
}

export function declaredCatalogFromFiles(dir, files) {
    const state = new Map();
    const problems = [];
    for (const name of [...files].sort()) {
        const sql = stripSqlComments(readFileSync(join(dir, name), 'utf8'));
        if (!CATALOG.test(sql)) continue;
        const inserts = applyInsert(state, sql, name, problems);
        const updates = applyUpdate(state, sql, name, problems);
        if (!inserts && !updates && /(?:insert\s+into|update)\s+(?:public\.)?diamond_reward_catalog/i.test(sql)) {
            problems.push(`${name}: diamond_reward_catalog write could not be read`);
        }
    }
    return { rows: state, problems };
}

export function declaredCatalogFromMigrations(dir) {
    const files = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
    return declaredCatalogFromFiles(dir, files);
}

export function compareDeclaredCatalog(rows, rewards) {
    const problems = [];
    for (const [key, row] of rows) {
        const cfg = rewards[key];
        if (!cfg) {
            problems.push(`${key}: declared in a migration, MISSING from src/config/diamondRewards.js`);
            continue;
        }
        const compare = [
            ['diamonds', row.diamonds, cfg.diamonds ?? 0],
            ['max_per_day', row.max_per_day, cfg.maxPerDay ?? null],
            ['counts_toward_daily_cap', row.counts_toward_daily_cap, cfg.countsTowardDailyCap === true],
            ['lifetime', row.lifetime, cfg.lifetime === true],
        ];
        for (const [field, declared, config] of compare) {
            if (declared === undefined) continue;
            if (declared !== config) {
                problems.push(`${key}.${field}: migration=${JSON.stringify(declared)} config=${JSON.stringify(config)}`);
            }
        }
    }
    return problems;
}
