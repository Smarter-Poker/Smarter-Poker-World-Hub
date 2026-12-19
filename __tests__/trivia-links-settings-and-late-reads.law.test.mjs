/**
 * Ledger row 195. Trivia links, settings and late reads.
 *   1. The PvP Elo Leaderboard link opens the PvP Elo board, not the last board used.
 *   2. A setting changed in the Trivia lobby reaches every open Trivia surface,
 *      and Sound Effects is stored under the name the haptics read.
 *   3. A slow Friend Challenge read never overwrites the read that replaced it.
 *   4. The Nightly banner goes away when no Nightly is scheduled any more.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import * as friendChallengeCopy from '../src/components/trivia/friendChallengeCopy.mjs';
import * as realtimeJitter from '../src/lib/trivia/realtimeJitter.mjs';
import * as socialGrowthHelpers from '../src/lib/trivia/socialGrowthHelpers.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const renderer = require('react-test-renderer');
const esbuild = require('esbuild');
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function sliceFunction(src, name) {
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} exists`);
    const end = src.indexOf('\n}\n', start);
    return src.slice(start, end + 2);
}

function loadComponent(rel, mocks) {
    const { code } = esbuild.transformSync(read(rel), { loader: 'jsx', format: 'cjs', jsx: 'automatic' });
    const mod = { exports: {} };
    const localRequire = (id) => {
        for (const [suffix, value] of Object.entries(mocks)) if (id.endsWith(suffix)) return value;
        if (id === 'react' || id.startsWith('react/')) return require(id);
        throw new Error(`unmocked import ${id}`);
    };
    new Function('require', 'module', 'exports', code)(localRequire, mod, mod.exports);
    return mod.exports.default;
}

const textOf = (tree) => JSON.stringify(tree.toJSON());
const flush = () => renderer.act(async () => { await new Promise((resolve) => setImmediate(resolve)); });

test('the PvP Elo link names its board and the leaderboard opens the board a link names', () => {
    assert.match(read('pages/hub/trivia/pvp.js'), /href="\/hub\/trivia\/leaderboard\?board=pvp_elo"/);
    const src = read('pages/hub/trivia/leaderboard.js');
    const boardFromQuery = new Function(`
        const SOLO_BOARD='solo', TOURNAMENT_BOARD='tournament', SEASON_BOARD='nightly_season', PVP_ELO_BOARD='pvp_elo';
        ${sliceFunction(src, 'boardFromQuery')}; return boardFromQuery;`)();
    assert.equal(boardFromQuery('pvp_elo'), 'pvp_elo');
    assert.equal(boardFromQuery(['PVP_ELO', 'solo']), 'pvp_elo');
    assert.equal(boardFromQuery('nightly_season'), 'nightly_season');
    for (const none of [undefined, '', 'constructor', '__proto__', '<script>']) assert.equal(boardFromQuery(none), null);
    assert.match(src, /if \(!router\.isReady\) return;\s*const requested = boardFromQuery/);
    assert.ok(src.indexOf("usePersistedState('sp-filters-trivia-leaderboard-board'") < src.indexOf('boardFromQuery(router.query'),
        'the link is applied after the saved board hydrates, or the saved board wins');
});

test('a lobby setting is stored under every name that reads it and announced', () => {
    const store = new Map([['trivia_settings', '[1,2]']]);
    const announced = [];
    const audio = { muted: null, ticks: null, setMuted(v) { this.muted = v; }, setShotClockTicksEnabled(v) { this.ticks = v; } };
    const mirror = new Function('window', 'localStorage', 'triviaAudio', 'notifyTriviaPreferenceRuntime', 'GAME_SETTINGS_KEY',
        `${sliceFunction(read('pages/hub/trivia/index.js'), 'mirrorGamePreference')}; return mirrorGamePreference;`)(
        {},
        { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
        audio,
        (prefs) => announced.push(prefs),
        'trivia_settings',
    );
    mirror('soundEffects', false);
    assert.deepEqual(JSON.parse(store.get('trivia_settings')), { audio: false, soundEffects: false });
    assert.equal(audio.muted, true);
    mirror('shotClockTicks', false);
    assert.equal(audio.ticks, false);
    mirror('highContrast', true);
    assert.deepEqual(announced.at(-1), { audio: false, soundEffects: false, shotClockTicks: false, highContrast: true });
    assert.equal(announced.length, 3);
});

test('a replaced Friend Challenge read neither shows its answer nor ends the loading state', async () => {
    const router = { query: { challenge: 'AAAAAA' }, push() {} };
    const pending = new Map();
    const loaded = [];
    const onChallengeLoaded = ({ challenge }) => loaded.push(challenge.challengeCode);
    const Panel = loadComponent('src/components/trivia/FriendChallengePanel.jsx', {
        'next/router': { useRouter: () => router },
        'console/TriviaConsole': { TriviaGlassAction: ({ label }) => React.createElement('button', null, label) },
        'lib/authUtils': {
            authedFetch: (url, options) => new Promise((resolve) => {
                pending.set(url, { signal: options.signal, reply: (body) => resolve({ ok: true, status: 200, json: async () => body }) });
            }),
        },
        'realtimeJitter.mjs': realtimeJitter,
        'socialGrowthHelpers.mjs': socialGrowthHelpers,
        'friendChallengeCopy.mjs': friendChallengeCopy,
    });
    let tree;
    await renderer.act(async () => { tree = renderer.create(React.createElement(Panel, { signedIn: true, onChallengeLoaded })); });
    const first = pending.get('/api/trivia/challenges?code=AAAAAA');
    router.query = { challenge: 'BBBBBB' };
    await renderer.act(async () => { tree.update(React.createElement(Panel, { signedIn: true, onChallengeLoaded })); });
    const second = pending.get('/api/trivia/challenges?code=BBBBBB');
    assert.ok(first && second);
    assert.equal(first.signal.aborted, true, 'the replaced read is aborted');
    const whileLoading = textOf(tree);
    first.reply({ success: true, challenge: { challengeCode: 'AAAAAA', stakeAmount: 25, status: 'open' } });
    await flush();
    assert.deepEqual(loaded, [], 'the late answer is dropped');
    assert.equal(textOf(tree), whileLoading, 'the panel still shows the second challenge loading');
    second.reply({ success: true, challenge: { challengeCode: 'BBBBBB', stakeAmount: 25, status: 'open' } });
    await flush();
    assert.deepEqual(loaded, ['BBBBBB']);
    assert.notEqual(textOf(tree), whileLoading);
    await renderer.act(async () => tree.unmount());
});

test('the Nightly banner is removed when the schedule has no next Nightly', () => {
    assert.match(read('src/components/trivia/NightlyCountdownBanner.jsx'), /if \(!next\) \{\s*setEvent\(null\);\s*return;\s*\}/);
});
