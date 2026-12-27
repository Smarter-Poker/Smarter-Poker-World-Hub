import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    makeCard,
    sortHandHighToLow,
    GAME_CONFIGS,
    PRESETS,
    parsePresetHands,
    calculateEquity,
} from '../src/lib/poker/pokerOddsEngine.js';
import {
    parseCardListFromParam,
    buildCardListParam,
} from '../src/lib/poker/oddsPermalink.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const POKER_TOOLS_PATH = path.join(REPO_ROOT, 'pages', 'hub', 'poker-tools.js');

const SUIT_SHORT = { spades: 's', hearts: 'h', diamonds: 'd', clubs: 'c' };
const fmt = (cards) => cards.map((c) => `${c.rank}${SUIT_SHORT[c.suit]}`);

test('sortHandHighToLow matches exact user screenshot PLO-5 hands', () => {
    const heroIn = [
        makeCard('A', 'spades'),
        makeCard('Q', 'hearts'),
        makeCard('A', 'hearts'),
        makeCard('10', 'diamonds'),
        makeCard('J', 'diamonds'),
    ];
    const villainIn = [
        makeCard('9', 'hearts'),
        makeCard('10', 'hearts'),
        makeCard('7', 'diamonds'),
        makeCard('6', 'diamonds'),
        makeCard('8', 'clubs'),
    ];

    assert.deepEqual(fmt(sortHandHighToLow(heroIn)), ['As', 'Ah', 'Qh', 'Jd', '10d']);
    assert.deepEqual(fmt(sortHandHighToLow(villainIn)), ['10h', '9h', '8c', '7d', '6d']);
});

test('sortHandHighToLow orders reverse-order input and breaks rank ties deterministically (spades < hearts < diamonds < clubs)', () => {
    const reverseSeven = [
        makeCard('2', 'clubs'),
        makeCard('3', 'diamonds'),
        makeCard('4', 'hearts'),
        makeCard('5', 'spades'),
        makeCard('6', 'clubs'),
        makeCard('7', 'diamonds'),
        makeCard('8', 'spades'),
    ];
    assert.deepEqual(
        fmt(sortHandHighToLow(reverseSeven)),
        ['8s', '7d', '6c', '5s', '4h', '3d', '2c'],
    );

    const fourAces = [
        makeCard('A', 'hearts'),
        makeCard('A', 'spades'),
        makeCard('A', 'diamonds'),
        makeCard('A', 'clubs'),
    ];
    assert.deepEqual(fmt(sortHandHighToLow(fourAces)), ['As', 'Ah', 'Ad', 'Ac']);

    const fourTens = [
        makeCard('10', 'clubs'),
        makeCard('10', 'diamonds'),
        makeCard('10', 'hearts'),
        makeCard('10', 'spades'),
    ];
    assert.deepEqual(fmt(sortHandHighToLow(fourTens)), ['10s', '10h', '10d', '10c']);
});

test('sortHandHighToLow does not mutate input array and handles empty/null/malformed inputs safely', () => {
    const original = [
        makeCard('2', 'clubs'),
        makeCard('A', 'spades'),
        makeCard('K', 'hearts'),
    ];
    const snapshot = original.map((c) => c.id);
    const sorted = sortHandHighToLow(original);

    assert.notEqual(sorted, original);
    assert.deepEqual(original.map((c) => c.id), snapshot);
    assert.deepEqual(fmt(sorted), ['As', 'Kh', '2c']);

    assert.deepEqual(sortHandHighToLow([]), []);
    assert.deepEqual(sortHandHighToLow(null), []);
    assert.deepEqual(sortHandHighToLow(undefined), []);
    assert.deepEqual(sortHandHighToLow('not-an-array'), []);
    assert.deepEqual(
        fmt(sortHandHighToLow([null, undefined, makeCard('7', 'clubs'), makeCard('K', 'spades')])),
        ['Ks', '7c'],
    );
});

test('sortHandHighToLow works across all 6 game types (nlhe, plo4, plo5, plo6, stud, razz) and stays compatible with calculateEquity & oddsPermalink', () => {
    const expectedGames = ['nlhe', 'plo4', 'plo5', 'plo6', 'stud', 'razz'];
    assert.deepEqual(Object.keys(GAME_CONFIGS), expectedGames);

    const fixtures = {
        nlhe: {
            hero: ['2c', 'As'],
            heroExpected: ['As', '2c'],
            villain: ['Kd', 'Kh'],
            villainExpected: ['Kh', 'Kd'],
            board: 'Qs,Js,10s,3d,4c',
        },
        plo4: {
            hero: ['7h', 'Ad', '10c', 'As'],
            heroExpected: ['As', 'Ad', '10c', '7h'],
            villain: ['5c', 'Kh', '9s', 'Kd'],
            villainExpected: ['Kh', 'Kd', '9s', '5c'],
            board: '2s,3s,4s,8d,9c',
        },
        plo5: {
            hero: ['As', 'Qh', 'Ah', '10d', 'Jd'],
            heroExpected: ['As', 'Ah', 'Qh', 'Jd', '10d'],
            villain: ['9h', '10h', '7d', '6d', '8c'],
            villainExpected: ['10h', '9h', '8c', '7d', '6d'],
            board: '2c,3c,4d,5h,Ks',
        },
        plo6: {
            hero: ['3d', 'Ac', '9s', 'Kh', '4c', 'Ad'],
            heroExpected: ['Ad', 'Ac', 'Kh', '9s', '4c', '3d'],
            villain: ['2h', 'Qd', '8c', 'Js', '5d', 'Qh'],
            villainExpected: ['Qh', 'Qd', 'Js', '8c', '5d', '2h'],
            board: '7s,6h,10d,2s,Kc',
        },
        stud: {
            hero: ['2c', '3d', '4h', '5s', '6c', '7d', '8s'],
            heroExpected: ['8s', '7d', '6c', '5s', '4h', '3d', '2c'],
            villain: ['9c', 'Ad', 'Kh', 'Qs', 'Jc', '10d', 'As'],
            villainExpected: ['As', 'Ad', 'Kh', 'Qs', 'Jc', '10d', '9c'],
            board: '',
        },
        razz: {
            hero: ['2c', 'Ah', '7d', '3s', '4d', '5c', '9s'],
            heroExpected: ['Ah', '9s', '7d', '5c', '4d', '3s', '2c'],
            villain: ['6c', '8d', 'Ks', 'Qh', 'Jc', '10d', '2h'],
            villainExpected: ['Ks', 'Qh', 'Jc', '10d', '8d', '6c', '2h'],
            board: '',
        },
    };

    for (const game of expectedGames) {
        const fx = fixtures[game];
        const rawHero = parseCardListFromParam(fx.hero.join(','));
        const rawVillain = parseCardListFromParam(fx.villain.join(','));
        const sortedHero = sortHandHighToLow(rawHero);
        const sortedVillain = sortHandHighToLow(rawVillain);

        assert.equal(sortedHero.length, GAME_CONFIGS[game].holeCards, `${game} hero card count`);
        assert.equal(sortedVillain.length, GAME_CONFIGS[game].holeCards, `${game} villain card count`);
        assert.deepEqual(fmt(sortedHero), fx.heroExpected, `${game} hero sorted high-to-low`);
        assert.deepEqual(fmt(sortedVillain), fx.villainExpected, `${game} villain sorted high-to-low`);

        // Permalink round-trip preserves sorted order
        assert.equal(buildCardListParam(sortedHero), fx.heroExpected.join(','));
        assert.deepEqual(fmt(parseCardListFromParam(buildCardListParam(sortedHero))), fx.heroExpected);

        // Exact river / 7-card stud/razz equity is identical whether sorted or unsorted
        const boardCards = fx.board ? parseCardListFromParam(fx.board) : [];
        const eqUnsorted = calculateEquity({ game, hands: [rawHero, rawVillain], board: boardCards, iterations: 100 });
        const eqSorted = calculateEquity({ game, hands: [sortedHero, sortedVillain], board: boardCards, iterations: 100 });
        assert.equal(eqSorted[0].equity, eqUnsorted[0].equity, `${game} hero equity matches`);
        assert.equal(eqSorted[1].equity, eqUnsorted[1].equity, `${game} villain equity matches`);
    }
});

test('parsePresetHands returns high-to-low sorted hands for every preset', () => {
    for (const [game, list] of Object.entries(PRESETS)) {
        for (const preset of list) {
            const parsed = parsePresetHands(preset.hands);
            for (const hand of parsed) {
                assert.deepEqual(
                    fmt(hand),
                    fmt(sortHandHighToLow(hand)),
                    `Preset ${game}:${preset.name} must be sorted high-to-low`,
                );
            }
        }
    }
});

test('pages/hub/poker-tools.js wires sortHandHighToLow into selectCard, removeCard, loadPreset, and URL hydration without sorting board', () => {
    const src = fs.readFileSync(POKER_TOOLS_PATH, 'utf8');

    assert.match(
        src,
        /import\s*\{[\s\S]*sortHandHighToLow[\s\S]*\}\s*from\s*['"]\.\.\/\.\.\/src\/lib\/poker\/pokerOddsEngine['"]/,
        'poker-tools.js must import sortHandHighToLow',
    );

    const selectCardBlock = src.match(/const selectCard = useCallback\([\s\S]*?\n    \}, \[[\s\S]*?\]\);/);
    assert.ok(selectCardBlock, 'selectCard callback must exist');
    assert.match(selectCardBlock[0], /sortHandHighToLow\(hand\)/, 'selectCard must sort hand high-to-low');
    assert.doesNotMatch(
        selectCardBlock[0],
        /setBoard\([\s\S]*sortHandHighToLow/,
        'selectCard must NOT sort board cards',
    );

    const removeCardBlock = src.match(/const removeCard = useCallback\([\s\S]*?\n    \}, \[\]\);/);
    assert.ok(removeCardBlock, 'removeCard callback must exist');
    assert.match(
        removeCardBlock[0],
        /sortHandHighToLow\(/,
        'removeCard must keep hand sorted high-to-low',
    );

    const loadPresetBlock = src.match(/const loadPreset = useCallback\([\s\S]*?\n    \}, \[\]\);/);
    assert.ok(loadPresetBlock, 'loadPreset callback must exist');
    assert.match(
        loadPresetBlock[0],
        /sortHandHighToLow/,
        'loadPreset must sort parsed hands high-to-low',
    );

    const hydrationBlock = src.match(/\/\* Hydrate initial matchup from URL query parameters[\s\S]*?\}, \[router\.isReady, router\.asPath\]\);/);
    assert.ok(hydrationBlock, 'URL query hydration useEffect must exist');
    // Hydration reads the link through the one shared parser (2026-12-23).
    assert.match(hydrationBlock[0], /parseOddsShareQuery\(router\.query\)/);
    const parser = fs.readFileSync(path.join(path.dirname(POKER_TOOLS_PATH), '../../src/lib/poker/oddsShareSpot.mjs'), 'utf8');
    assert.match(
        parser,
        /handKeys\.slice\([^\n]*sortHandHighToLow\(/,
        'URL query hydration must sort hydrated hands high-to-low',
    );
    assert.doesNotMatch(
        hydrationBlock[0],
        /setBoard\([\s\S]*sortHandHighToLow/,
        'URL query hydration must NOT sort board cards',
    );
});

test('pages/hub/poker-tools.js renders Spades suit icon in solid black (#000000) with light halo and visible active accent', () => {
    const src = fs.readFileSync(POKER_TOOLS_PATH, 'utf8');

    const suitColorsMatch = src.match(/const SUIT_COLORS\s*=\s*\{([^}]+)\}/);
    assert.ok(suitColorsMatch, 'SUIT_COLORS constant must exist');
    assert.match(suitColorsMatch[1], /spades:\s*['"]#000000['"]/i, 'SUIT_COLORS.spades must be #000000');
    assert.doesNotMatch(suitColorsMatch[1], /spades:\s*['"]#E4E6EB['"]/i, 'SUIT_COLORS.spades must not be white #E4E6EB');
    assert.doesNotMatch(suitColorsMatch[1], /spades:\s*['"]#fff(?:fff)?['"]/i, 'SUIT_COLORS.spades must not be white');

    assert.match(src, /data-suit=\{suit\}/, '.odds-suits buttons must expose data-suit={suit}');
    assert.match(src, /'--suit-accent':\s*SUIT_ACCENTS\[suit\]/, '.odds-suits buttons must pass --suit-accent');
    assert.match(
        src,
        /\.odds-page\s+\.odds-suits\s+button\[data-suit="spades"\]\s+svg\s*\{[^}]*fill:\s*#000000/i,
        'Spades SVG must have explicit #000000 fill',
    );
    assert.match(
        src,
        /\.odds-page\s+\.odds-suits\s+button\[data-suit="spades"\]\s+svg\s*\{[^}]*paint-order:\s*stroke\s+fill/i,
        'Spades SVG must paint halo behind solid black fill',
    );
    assert.match(
        src,
        /\.odds-page\s+\.odds-suits\s+button\[aria-pressed=true\]\s*\{[^}]*border-color:\s*var\(--suit-accent/,
        'Active suit button border must use --suit-accent so Spades stays visible',
    );
    assert.match(
        src,
        /\.odds-suits\s+button\[aria-pressed=true\]::after\s*\{[^}]*background:\s*var\(--suit-accent/,
        'Active suit button underline must use --suit-accent so Spades stays visible',
    );
});

test('pages/hub/poker-tools.js removes the calculator seal and renders the full vault scene across the header background', () => {
    const src = fs.readFileSync(POKER_TOOLS_PATH, 'utf8');

    assert.match(
        src,
        /<BankrollImageHeader\s+art="poker-odds"\s+section="odds"\s+title="Poker Odds Calculator"\s+seal=\{false\}\s+className="odds-masthead"/,
        'Poker Odds Calculator header must opt out of the round seal and apply odds-masthead',
    );
    assert.match(
        src,
        /\.odds-page\s+\.odds-masthead\s*>\s*img\s*\{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*mask-image:\s*none/i,
        'Poker Odds Calculator header scene must fill 100% width and height without a left fade mask',
    );
});
