/**
 * LAW: A SAVE THE PLAYER IS TOLD ABOUT WAS SAVED (2026-12-26).
 *
 * "Report submitted" was shown for every report on a player, and user_reports held
 * 0 rows: the insert named a column that does not exist, the refusal went to the
 * console, and the next line said it worked. Saved articles, Read Later, the Tilt
 * Journal and the Opponent Profiler had 0 rows for the same reason, and Follow on
 * the Friends page always failed. Column names are checked everywhere by
 * scripts/ci/test-world-hub-schema-contract.mjs. This file checks the rest: what is
 * written fits the live table, a refusal is not reported as success, and the
 * browser does not attempt writes only the server may make.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { opponentToRow, rowToOpponent, rowToTiltEntry, tiltEntryToRow } from '../src/world/components/Jarvis/jarvisNotebook.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const live = JSON.parse(read('scripts/ci/world-hub-schema-manifest.json')).tables;
const fits = (table, row) => assert.deepEqual(Object.keys(row).filter((c) => !live[table].columns.includes(c)), [], table);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A database that refuses a column the live table does not have, as PostgREST does. */
function strictDatabase() {
    const rows = {};
    const from = (table) => {
        const answer = { data: null, error: null };
        const q = {
            upsert(row) {
                const bad = Object.keys(row).find((c) => !live[table].columns.includes(c));
                if (bad) answer.error = { code: 'PGRST204', message: `Could not find the '${bad}' column of '${table}'` };
                else { (rows[table] ||= []).push(row); answer.data = row; }
                return q;
            },
            select: () => q, maybeSingle: async () => answer,
        };
        q.insert = q.upsert;
        return q;
    };
    return { rows, from };
}

async function service(file, db) {
    const key = `__law_db_${path.basename(file, '.js')}`;
    globalThis[key] = db;
    const src = read(file).replace(/import \{ supabase \} from '\.\.\/lib\/supabase';/, `const supabase = globalThis.${key};`);
    assert.ok(src.includes(key), `${file} reads the shared client`);
    return import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
}

test('an article is saved to bookmarks and to Read Later', async () => {
    const article = { title: 'T', url: 'https://x.test/a', source: 'S', thumbnail: 'https://x.test/i.png' };
    for (const [file, fn, table] of [
        ['src/services/newsBookmarks.js', 'addNewsBookmark', 'news_bookmarks'],
        ['src/services/newsReadLater.js', 'addToReadLater', 'news_read_later'],
    ]) {
        const db = strictDatabase();
        const saved = await (await service(file, db))[fn]('u1', 'a1', article);
        assert.ok(saved, `${fn} answered that the save failed`);
        assert.equal(db.rows[table].length, 1);
        assert.equal(db.rows[table][0].article_source, 'S');
    }
});

test('the Tilt Journal and Opponent Profiler write what their tables hold, and read it back', () => {
    const entry = { id: '1766700000000', timestamp: '2026-12-26T16:00:00.000Z', trigger: 'Bad beat', intensity: 4, situation: 'AA', response: 'Took a break', outcome: '' };
    const row = tiltEntryToRow('u1', entry);
    fits('tilt_journal', row);
    assert.match(row.id, UUID, 'a clock id is not a UUID and is replaced');
    assert.deepEqual(rowToTiltEntry(row), { ...entry, id: row.id });

    const villain = { id: row.id, name: 'Seat 4', position: 'BTN', notes: ['3-bets light', 'Never folds'], style: 'loose-aggressive', stats: { vpip: '40', pfr: '30', aggression: '4', foldToRaise: '10' }, tags: ['Tricky postflop'] };
    const stored = opponentToRow('u1', villain);
    fits('opponent_profiles', stored);
    assert.deepEqual(rowToOpponent(stored), villain);
});

test('a refused report or block is not announced as done', () => {
    const page = read('pages/hub/user/[username].js');
    for (const [table, done, failed] of [
        ['user_reports', "setProfileMenuMsg('Report Submitted')", 'Report Failed'],
        ['blocked_users', "setProfileMenuMsg('User Blocked')", 'Block Failed'],
    ]) {
        const start = page.indexOf(`.from('${table}').insert(`);
        const success = page.indexOf(done, start);
        assert.ok(start > 0 && success > start, `${table} insert and its message`);
        assert.match(page.slice(start, success), /if \(err_\w+[^\n]*\) throw err_\w+;/, `${table}: a refusal must stop before "${done}"`);
        assert.ok(page.slice(success, success + 700).includes(failed), `${table}: the player is told it failed`);
    }
});

test('the browser does not attempt a write only the server may make', () => {
    // [table, methods the row rules refuse for a signed-in player]. A refused UPDATE is
    // the quiet one: it changes 0 rows and answers with no error.
    const refused = [['notifications', 'insert|upsert'], ['social_likes', 'update'], ['social_follows', 'update']];
    const hits = []; let files = 0;
    const walk = (dir) => {
        for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const rel = `${dir}/${e.name}`;
            if (e.isDirectory()) { if (rel !== 'pages/api') walk(rel); continue; }
            if (!/\.(jsx?|tsx?)$/.test(e.name)) continue;
            files += 1;
            const src = read(rel);
            // Server modules are handed their client; browser code uses the shared `supabase`.
            if (!/import \{[^}]*\bsupabase\b[^}]*\} from/.test(src)) continue;
            for (const [table, methods] of refused) {
                const re = new RegExp(`\\bsupabase\\s*\\.from\\(\\s*'${table}'\\s*\\)\\s*\\.(?:${methods})\\(`, 'g');
                for (const m of src.matchAll(re)) hits.push(`${rel}:${src.slice(0, m.index).split('\n').length} ${table}`);
            }
        }
    };
    for (const d of ['pages', 'src']) walk(d);
    assert.ok(files > 1500, `the scan read ${files} files`);
    assert.deepEqual(hits, []);
});
