/**
 * NO EMOJI IN HOME GAME SOURCE (CLAUDE.md rule 7). A bare pictograph in JSX or
 * a toast icon breaks the SWC build. This reads every Home Game player file,
 * so a new one is covered the day it is added.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = /\.(?:jsx?|mjs|tsx?|css)$/;

function walk(target) {
    const full = path.join(ROOT, target);
    if (!fs.existsSync(full)) return [];
    if (fs.statSync(full).isFile()) return SOURCE.test(target) ? [target] : [];
    return fs.readdirSync(full).flatMap(name => walk(path.join(target, name)));
}

const files = [
    'src/components/home-games', 'src/lib/home-games', 'pages/hub/home-games', 'pages/hub/home-games.js',
    'pages/hub/my-poker-nights.js', 'pages/room-live.js', 'src/world/RecentWorldCards.jsx', 'src/lib/push/push-actions.mjs',
].flatMap(walk);

test('no Home Game player file contains an emoji or pictograph', () => {
    assert.ok(files.length > 40, 'the Home Game files were found: ' + files.length);
    for (const required of ['src/components/home-games/HomeGamesSeatReservation.jsx', 'pages/hub/my-poker-nights.js',
        'pages/room-live.js', 'pages/hub/home-games/in/[state]/[city].js', 'pages/hub/home-games/in/[state]/index.js']) {
        assert.ok(files.includes(required), required + ' is checked');
    }
    const found = [];
    for (const file of files) {
        fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
            const hit = line.match(/\p{Extended_Pictographic}|\uFE0F/u);
            if (hit) found.push(file + ':' + (i + 1) + ' U+' + hit[0].codePointAt(0).toString(16).toUpperCase());
        });
    }
    assert.deepEqual(found, []);
});

test('the roster seating notice is a plain toast with no icon', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/home-games/HomeGamesSeatReservation.jsx'), 'utf8');
    assert.match(src, /toast\.info\('Seating From The Roster Is Available On The Host Dashboard\.'\);/);
    assert.doesNotMatch(src, /icon:\s*'/);
});
