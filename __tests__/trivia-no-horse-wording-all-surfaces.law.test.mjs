/**
 * Owner law, 2026-12-02: "it can NEVER EVER say HORSE as any opponent or name".
 * Extends the nightly-tournament law to every player-facing Trivia surface:
 * head-to-head, the lobby, the leaderboards, share cards and page summaries.
 * The server enum value 'horse', identifiers such as isHorse, and comments are
 * data and documentation, not copy. Operator-only tools are out of scope.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { toPvpDto, toPvpQuoteDto, toPvpHistoryDto } from '../src/lib/trivia/pvpMatchmakingPolicy.mjs';
import { isAuthoritativePvpQuote } from '../src/components/trivia/pvp/pvpModel.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const stripComments = (text) => text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/ .*$/gm, '');

function walk(rel, out = []) {
    for (const name of readdirSync(join(ROOT, rel))) {
        const child = `${rel}/${name}`;
        if (statSync(join(ROOT, child)).isDirectory()) walk(child, out);
        else if (/\.(js|jsx|mjs|ts|tsx)$/.test(name)) out.push(child);
    }
    return out;
}

// Operator, simulation and rules-registry sources never reach a player.
const NOT_PLAYER_FACING = new Set([
    'src/lib/trivia/economySimulationMonteCarlo.mjs',
    'src/lib/trivia/economySimulation.mjs',
    'src/lib/trivia/opsWatchdogModel.mjs',
    'src/lib/trivia/operationsSnapshot.mjs',
    'src/lib/trivia/rules/index.mjs',
    'src/lib/trivia/integrityAndElo.mjs',
]);

const PLAYER_SURFACES = [
    ...walk('src/components/trivia'),
    ...walk('pages/hub/trivia'),
    ...walk('src/lib/trivia').filter(rel => !NOT_PLAYER_FACING.has(rel)),
    'src/config/triviaModeRegistry.mjs',
    'pages/api/trivia/og-result-card.js',
    'pages/api/trivia/tournament-highlights.js',
];

test('no player-facing Trivia source prints the word Horse', () => {
    assert.ok(PLAYER_SURFACES.length > 60, 'the walk found the Trivia sources');
    const offenders = [];
    for (const rel of PLAYER_SURFACES) {
        const lines = stripComments(read(rel)).split('\n');
        lines.forEach((line, index) => {
            // "Horseshoe" is a casino, HORSE is a mixed game, and the one legacy
            // literal the quote validator still accepts from an old server.
            const cleaned = line.replace(/Horseshoe/g, '').replace(/\bHORSE\b/g, '')
                .replace("['House Player', 'Smarter Horse'].includes(value.horseLabel)", '');
            if (/\bHorses?\b/.test(cleaned)) offenders.push(`${rel}:${index + 1}: ${line.trim().slice(0, 120)}`);
        });
    }
    assert.deepEqual(offenders, []);
});

test('Trivia page summaries do not print the word Horse', () => {
    for (const rel of ['src/lib/seo/hubPageSummariesData.js', 'src/components/seo/HubPageSummary.js']) {
        const source = read(rel);
        const keys = [...source.matchAll(/^\s{2}'(trivia[a-z-]*)': \{/gm)].map(m => m[1]);
        assert.ok(keys.length >= 3, `${rel} has Trivia summaries`);
        for (const key of keys) {
            const start = source.indexOf(`'${key}': {`);
            const block = source.slice(start, source.indexOf('\n  },', start));
            assert.doesNotMatch(block, /horse/i, `${rel} ${key}`);
        }
    }
});

test('head-to-head DTOs never carry the legacy literal, whatever the database sent', () => {
    const status = toPvpDto({
        state: 'playing',
        match: {
            id: '22222222-2222-4222-8222-222222222222', match_id: '22222222-2222-4222-8222-222222222222', kind: 'horse', stake: 50,
            opponent: { is_horse: true, kind: 'horse', display_name: 'Smarter Horse', label: 'Smarter Horse' },
        },
    });
    assert.equal(status.match?.opponent?.displayName, 'Player');
    assert.doesNotMatch(JSON.stringify(status), /Smarter Horse/);
    const history = toPvpHistoryDto({
        success: true,
        items: [{ outcome: 'win', opponent: { is_horse: true, label: 'Smarter Horse', display_name: 'Smarter Horse' } }],
    });
    assert.doesNotMatch(JSON.stringify(history), /Smarter Horse/);
    const quote = toPvpQuoteDto({ success: true, horseLabel: 'Smarter Horse' }, { horsesAllowed: true });
    assert.doesNotMatch(JSON.stringify(quote), /Smarter Horse/);
});

// Ledger 190 (2026-12-17): the quote no longer carries a house label or a
// human-first flag at all, so the validator no longer checks either. The
// 2026-12-03 compatibility list existed because the validator pinned the label
// text; with no label to pin, a later wording change cannot strand a page.
test('the quote validator depends on no house label, so wording can never strand a page', () => {
    const source = stripComments(read('src/components/trivia/pvp/pvpModel.mjs'));
    assert.doesNotMatch(source, /horseLabel|humanFirst/);
    assert.equal(typeof isAuthoritativePvpQuote, 'function');
});

// Round 2 hardening (2026-12-03). Root cause of the remaining leak: three
// screens printed `opponent.displayName || opponent.label`, and the database
// still sends `label: 'Smarter Horse'` for a house opponent. Every opponent
// name now goes through one helper, and no screen may fall back to the raw
// server label again.
test('every opponent name goes through opponentDisplayName and never says Horse', async () => {
    const labelModule = await import('../src/lib/trivia/opponentLabel.mjs');
    const { opponentDisplayName } = labelModule;
    // Ledger 190: there is no client-side "is this opponent a horse" helper.
    assert.equal('isHouseOpponent' in labelModule, false);
    for (const opponent of [
        { label: 'Smarter Horse' },
        { kind: 'horse', displayName: 'RiverKing' },
        { is_horse: true, display_name: null, label: 'Smarter Horse' },
        { isHorse: true },
        { displayName: '', label: 'Smarter Horse' },
    ]) {
        assert.equal(opponentDisplayName(opponent), opponent.displayName === 'RiverKing' ? 'RiverKing' : 'Player');
    }
    assert.equal(opponentDisplayName({ displayName: 'AlicePro', label: 'Player' }), 'AlicePro');
    assert.equal(opponentDisplayName({ display_name: 'Bob' }), 'Bob');
    assert.equal(opponentDisplayName({ displayName: 'Horse 14' }), 'Player');
    assert.equal(opponentDisplayName(null, 'Opponent'), 'Opponent');
    assert.equal(opponentDisplayName(null, 'Smarter Horse'), 'Player');

    const rendered = walk('src/components/trivia')
        .concat(walk('pages/hub/trivia'), walk('src/lib/trivia'))
        .filter(rel => rel !== 'src/lib/trivia/opponentLabel.mjs');
    for (const rel of rendered) {
        const code = stripComments(read(rel));
        assert.doesNotMatch(code, /opponent\??\.(?:displayName|display_name)\s*\|\|\s*[\w?.]*opponent\??\.label/,
            `${rel} falls back to the raw server opponent label; use opponentDisplayName`);
    }
});

test('public fields count confirmed players together and expose no player-type controls', async () => {
    const { formatPlayerCount } = await import('../src/lib/trivia/competitiveLobbyModel.mjs');
    // Ledger 190: the server sends one count for everyone entered; the client
    // cannot split the field because it never receives the parts.
    assert.equal(formatPlayerCount({ playersEntered: 16 }), '16');
    assert.equal(formatPlayerCount({ humansEntered: 5, horsesEntered: 11 }), 'Pending');
    assert.equal(formatPlayerCount({}), 'Pending');
    assert.equal(formatPlayerCount({ playersEntered: -1 }), 'Pending');
    assert.doesNotMatch(read('pages/api/trivia/tournament-highlights.js'), /return 'House Player'/);
    for (const rel of PLAYER_SURFACES.filter(path =>
        /^(src\/components\/trivia|pages\/hub\/trivia)\//.test(path) && !path.includes('/admin/'))) {
        const source = stripComments(read(rel)).replace("['House Player', 'Smarter Horse'].includes(value.horseLabel)", '');
        assert.doesNotMatch(source, /\b(?:Humans?|House Players?|Player Type)\b|kind=(?:human|horse)\b/, rel);
    }
});

test('one public screen name survives the live, resume, receipt and history paths for both seat types', async () => {
    const { sanitizePvpResume } = await import('../src/lib/trivia/competitiveLobbyModel.mjs');
    const { opponentDisplayName } = await import('../src/lib/trivia/opponentLabel.mjs');
    const { formatPvpSupportReceipt } = await import('../src/components/trivia/pvp/pvpModel.mjs');
    for (const is_horse of [true, false]) {
        const opponent = { is_horse, display_name: '  RiverLane77  ', label: 'Smarter Horse', private_id: 'private' };
        const live = toPvpDto({ state: 'playing', match: { id: '22222222-2222-4222-8222-222222222222', opponent } });
        const history = toPvpHistoryDto({ success: true, items: [{ outcome: 'win', opponent }] });
        for (const seat of [live.match.opponent, sanitizePvpResume(live).match.opponent, history.items[0].opponent]) {
            assert.equal(opponentDisplayName(seat), 'RiverLane77');
            assert.equal(seat.displayName, 'RiverLane77');
            assert.equal('private_id' in seat, false);
            assert.match(formatPvpSupportReceipt({ result: { outcome: 'win', opponent: seat } }), /Vs RiverLane77/);
        }
    }
    for (const displayName of ['House Player', 'Human', 'Smarter Horse', 'Horse 14', '']) {
        assert.equal(opponentDisplayName({ displayName, label: 'Internal' }), 'Player');
    }
});
