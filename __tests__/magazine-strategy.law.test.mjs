/**
 * Magazine Strategy Lab laws (Dan, 2026-12-22: more original strategy
 * content, so the magazine stops repeating itself).
 *
 *   STRAT 1  No spot prints twice within 12 months, and the three labs never
 *            print the same spot.
 *   STRAT 2  Every figure a pool spot prints is in its named source, every
 *            spot's cards and answer match that source, and every link goes
 *            to a page that exists in pages/.
 *   STRAT 3  The Strategy Desk's validator refuses invented figures, spelled
 *            out quantities, false solver or Nash claims, copied catalog
 *            text, a wrong answer, overlong copy and a headline that is not
 *            Title Case.
 *   STRAT 4  The compiler prints a banked write-up only while it is valid and
 *            otherwise falls back to the catalog's own text, within the gate.
 *   STRAT 5  A re-harvest keeps the banked write-up on the spot's row.
 *   STRAT 6  The daily refresh runs the desk and its errors reach the
 *            watchdog's failure line.
 *   STRAT 7  New spots get a signed card picture, not the fallback.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const catalog = await import('../src/lib/magazine/strategySpotCatalog.mjs');
const desk = await import('../src/lib/magazine/strategyDesk.mjs');
const {
    MAGAZINE_STRATEGY_SPOTS,
    STRATEGY_LANES,
    STRATEGY_LANE_SPOTS,
    STRATEGY_NO_REPEAT_MONTHS,
    strategySpotsForPeriod,
    strategySpotBySlug,
    unsourcedSpotNumbers,
    toSymbolCard,
} = catalog;

function periodAt(offset) {
    const base = 2026 * 12 + 11 + offset;
    return `${Math.floor(base / 12)}-${String((base % 12) + 1).padStart(2, '0')}`;
}

const SPOT_SLUG = 'push-fold-10bb-btn-k5o';
const VALID = Object.freeze({
    answerKey: 'A',
    headline: 'Why K5o Earns A Shove On The Button',
    lead: 'Count the dead money and the players still to act before deciding whether a weak king is strong enough to move in.',
    analysis: [
        'At 10BB the chart pushes 43.3% of hands from the button, and K5o sits inside that range. Folding gives up the blinds and ante every orbit, while a push wins them at once whenever everyone folds.',
        'When the big blind does call, the chart expects a tighter calling range, so the king still keeps live cards against many of those hands.',
    ],
    takeaway: 'With a short stack on the button, weak kings that sit inside the push range belong in the middle.',
});

test('STRAT 1: no Strategy Lab spot prints twice within 12 months, and the three labs never share a spot', () => {
    for (const lane of STRATEGY_LANES) {
        assert.ok(STRATEGY_LANE_SPOTS[lane].length >= STRATEGY_NO_REPEAT_MONTHS, `the ${lane} lane holds at least 12 spots`);
    }
    const slugs = MAGAZINE_STRATEGY_SPOTS.map((s) => s.slug);
    assert.equal(new Set(slugs).size, slugs.length, 'every pool spot has its own slug');
    const printed = [];
    for (let i = -24; i < 60; i += 1) {
        const month = strategySpotsForPeriod(periodAt(i));
        const three = STRATEGY_LANES.map((lane) => month[lane].slug);
        assert.equal(new Set(three).size, 3, `${periodAt(i)}: the three labs print three different spots`);
        for (const lane of STRATEGY_LANES) assert.equal(month[lane].lane, lane, `${periodAt(i)}: the ${lane} lab prints a ${lane} spot`);
        printed.push(three);
    }
    for (let i = 0; i < printed.length; i += 1) {
        for (let j = i + 1; j < Math.min(printed.length, i + STRATEGY_NO_REPEAT_MONTHS); j += 1) {
            for (const slug of printed[i]) {
                assert.ok(!printed[j].includes(slug), `${slug} printed in ${periodAt(i - 24)} and again ${j - i} months later`);
            }
        }
    }
    assert.deepEqual(strategySpotsForPeriod('2026-12'), strategySpotsForPeriod('2026-12'), 'the pick is deterministic');
    // The Weekly Wire spots the November 2026 issue printed come round no sooner than 12 months later.
    for (const slug of ['btn-vs-bb-turn-overbet-brick-202611', 'plo5-wrap-plus-flushdraw-spr3-202611', 'satellite-stone-bubble-kk-fold-math-202611', 'turn-probe-bet-after-flop-checkthrough-202611']) {
        for (let i = 0; i < 11; i += 1) {
            const month = strategySpotsForPeriod(periodAt(i));
            assert.ok(!STRATEGY_LANES.some((lane) => month[lane].slug === slug), `${slug} does not return in ${periodAt(i)}`);
        }
    }
});

test('STRAT 2: every figure a pool spot prints is in its named source, and its cards, answer and link match the source', async () => {
    const { SPOT_OF_THE_WEEK_CATALOG } = await import('../src/lib/newsletter/weeklyWireCatalog.mjs');
    const { PLO_MATCHUP_SPOTS } = await import('../src/content/tools/ploMatchupSpots.mjs');
    const { PUSH_FOLD_SPOTS, parsePushFoldRangeSet } = await import('../src/content/tools/pushFoldSpots.mjs');
    const { GTO_LEAK_FINDER_SPOTS } = await import('../src/content/tools/gtoLeakFinderSpots.js');
    const { TRAINING_QUESTION_ROWS } = await import('../src/lib/magazine/strategySpotSources.mjs');

    for (const spot of MAGAZINE_STRATEGY_SPOTS) {
        const where = spot.slug;
        assert.ok(spot.source && (spot.source.path || spot.source.table) && spot.source.ref, `${where}: names its source`);
        assert.deepEqual(unsourcedSpotNumbers(spot), [], `${where}: prints only figures its source holds`);
        const keys = spot.options.map((o) => o.key);
        assert.ok(keys.includes(spot.correctKey), `${where}: the answer is one of its options`);
        assert.ok(spot.options.length >= 2 && spot.options.length <= 3, `${where}: two or three options fit the page`);
        const cards = [...spot.heroCards, ...(spot.villainCards || []), ...spot.boardCards].filter(Boolean);
        assert.equal(new Set(cards).size, cards.length, `${where}: no card appears twice`);

        if (spot.source.path) {
            assert.ok(fs.existsSync(path.join(REPO, spot.source.path)), `${where}: source file exists`);
            assert.ok(read(spot.source.path).includes(spot.source.ref), `${where}: source file holds ${spot.source.ref}`);
        } else {
            assert.equal(spot.source.table, 'training_questions', `${where}: a table source is training_questions`);
            assert.match(spot.source.ref, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, `${where}: names the row id`);
        }

        // Every link opens a page that exists in pages/.
        const url = new URL(spot.targetUrl);
        assert.equal(url.origin, 'https://smarter.poker', `${where}: links to our own site`);
        const p = url.pathname;
        const page =
            p.startsWith('/tools/plo-matchups/') ? 'pages/tools/plo-matchups/[slug].js'
            : p.startsWith('/tools/push-fold/') ? 'pages/tools/push-fold/[slug].js'
            : p === '/tools/gto-leak-finder' ? 'pages/tools/gto-leak-finder/index.js'
            : p === '/hub/training/hand-lab' ? 'pages/hub/training/hand-lab.js'
            : '';
        assert.ok(page && fs.existsSync(path.join(REPO, page)), `${where}: ${p} is a real page`);

        const sym = (list) => list.map(toSymbolCard);
        if (spot.source.path === 'src/lib/newsletter/weeklyWireCatalog.mjs') {
            const src = SPOT_OF_THE_WEEK_CATALOG.find((s) => s.slug === spot.source.ref);
            assert.equal(spot.sourceFacts, JSON.stringify(src), `${where}: copied from the Weekly Wire spot unchanged`);
            assert.equal(spot.correctKey, src.correctKey);
        } else if (spot.source.path === 'src/content/tools/ploMatchupSpots.mjs') {
            const src = PLO_MATCHUP_SPOTS.find((s) => s.slug === spot.source.ref);
            assert.ok(p.endsWith(`/${src.slug}`), `${where}: links to its own matchup page`);
            assert.deepEqual(spot.heroCards, sym(src.heroCards));
            assert.deepEqual(spot.villainCards, sym(src.villainCards));
            const gap = src.heroEquityPct - src.villainEquityPct;
            assert.equal(spot.correctKey, Math.abs(gap) < 1 ? 'C' : gap > 0 ? 'A' : 'B', `${where}: the answer follows the verified equities`);
        } else if (spot.source.path === 'src/content/tools/pushFoldSpots.mjs') {
            const src = PUSH_FOLD_SPOTS.find((s) => s.slug === spot.source.ref);
            const hand = JSON.parse(spot.sourceFacts).magazineHand;
            assert.ok(p.endsWith(`/${src.slug}`), `${where}: links to its own chart page`);
            assert.equal(spot.correctKey, parsePushFoldRangeSet(src.shoveRange).has(hand) ? 'A' : 'B', `${where}: push only when the chart's own range holds ${hand}`);
            assert.ok(!/nash/i.test(`${spot.title} ${spot.verdictLabel} ${spot.evSummary}`) || src.isNash, `${where}: an approximate chart is never called Nash`);
            assert.deepEqual(spot.heroCards.map((c) => c[0]), [hand[0], hand[1]], `${where}: the cards are ${hand}`);
        } else if (spot.source.path === 'src/content/tools/gtoLeakFinderSpots.js') {
            const src = GTO_LEAK_FINDER_SPOTS.find((s) => s.id === spot.source.ref);
            const best = src.options.find((o) => o.isOptimal);
            assert.equal(spot.options.find((o) => o.key === spot.correctKey).label, best.label, `${where}: the answer is the source's optimal option`);
            assert.deepEqual(spot.heroCards, src.heroCards.map(toSymbolCard));
        } else {
            const row = TRAINING_QUESTION_ROWS.find((r) => r.id === spot.source.ref);
            assert.ok(row, `${where}: the copied row exists`);
            assert.equal(spot.options.find((o) => o.key === spot.correctKey).label, row.correct_answer, `${where}: the answer is the row's answer`);
            assert.equal(spot.solverFrequency, row.correct_answer, `${where}: a trainer spot prints its answer, never a frequency (the row has none)`);
            assert.equal(spot.verdictLabel, 'Trainer Verdict');
            const ranks = row.hero_hand.replace(/[shdc](?=[2-9TJQKA]|$)/g, '').replace(/[so]$/, '');
            assert.deepEqual(spot.heroCards.map((c) => c[0]), [ranks[0], ranks[1]], `${where}: the cards are ${row.hero_hand}`);
            assert.deepEqual(spot.boardCards, row.board_cards.map(toSymbolCard));
        }
    }
});

test('STRAT 3: the Strategy Desk validator refuses invented figures and any write-up that does not fit or is not ours', () => {
    const spot = strategySpotBySlug(SPOT_SLUG);
    const ok = desk.checkStrategyWriteup(spot, VALID);
    assert.ok(ok.writeup, `the sample write-up passes (${ok.reason})`);
    assert.equal(ok.writeup.source, desk.strategySpotFingerprint(spot));
    const refuse = (patch, why) => {
        const out = desk.checkStrategyWriteup(spot, { ...VALID, ...patch });
        assert.equal(out.writeup, null, `refused: ${why}`);
        return out.reason;
    };
    assert.match(refuse({ analysis: [`${VALID.analysis[0]} The big blind calls 61% of the time.`] }, 'an invented percentage'), /figure 61/);
    assert.match(refuse({ takeaway: 'Push the top 20 hands from the button whenever you hold under ten blinds.' }, 'an invented count'), /figure 20/);
    assert.match(refuse({ headline: 'Why K5o Earns A 2.5x Shove On The Button' }, 'an invented multiple'), /figure 2\.5/);
    assert.match(refuse({ takeaway: 'Weak kings inside the push range move in, and three of them in a row is still fine.' }, 'a spelled out quantity'), /quantity/);
    assert.match(refuse({ headline: 'Why K5o earns a shove on the button' }, 'a headline not in Title Case'), /Title Case/);
    assert.match(refuse({ answerKey: 'B' }, 'the wrong answer'), /answer/);
    assert.match(refuse({ analysis: [`${VALID.analysis[0]} The solver agrees with this push in every run.`] }, 'a solver claim on a chart spot'), /solver/);
    assert.match(refuse({ analysis: [`${VALID.analysis[0]} This is the Nash push for the seat.`] }, 'a Nash claim on an approximate chart'), /Nash/);
    assert.match(refuse({ analysis: [`${VALID.analysis[0]} ${'More words here. '.repeat(30)}`] }, 'overlong analysis'), /length/);
    assert.match(refuse({ analysis: ['Approximate Push Range: 43.3% Of Hands (574 Of 1,326 Combos). Approximate Big Blind Call Range: 35.1% (466 Combos). Folding loses the blinds every orbit, and the button is the best seat at the table from which to move in with a weak king.'] }, 'the catalog text copied back'), /catalog/);
    assert.match(refuse({ lead: 'Think it over \u2014 then push.' }, 'a long dash'), /lead length|forbidden/);
    // Every figure the spot itself holds stays usable.
    assert.ok(desk.checkStrategyWriteup(spot, { ...VALID, takeaway: 'At 10BB the chart pushes 43.3% of hands, and 574 of 1,326 combos is a wide net.' }).writeup);

    // A banked write-up is printable only while current and still valid.
    const row = { metadata_json: { strategyDesk: ok.writeup } };
    assert.ok(desk.currentStrategyWriteup(row, spot));
    assert.equal(desk.currentStrategyWriteup({ metadata_json: { strategyDesk: { ...ok.writeup, source: 'stale' } } }, spot), null, 'a write-up for an older version of the spot is not printed');
    assert.equal(desk.currentStrategyWriteup({ metadata_json: { strategyDesk: { ...ok.writeup, takeaway: 'Push 72% of hands from the button whenever the blinds fold.' } } }, spot), null, 'a banked write-up edited to an invented figure is not printed');
    // Lengths fit the page the quality gate enforces.
    assert.ok(desk.STRATEGY_ANALYSIS_MAX_CHARS + desk.STRATEGY_TAKEAWAY_MAX_CHARS + desk.KEY_TAKEAWAY_PREFIX.length <= 590);
});

test('STRAT 4: the compiler prints a valid banked write-up and falls back to the catalog text when it is not valid', async () => {
    const { buildMagazineManifestFromVault } = await import('../src/lib/magazine/magazineCompiler.mjs');
    const { runMagazineQualityGate } = await import('../src/lib/magazine/magazineQualityGate.mjs');
    const month = strategySpotsForPeriod('2026-12');
    assert.equal(month.icm.slug, SPOT_SLUG, 'the sample spot is December 2026 in the tournament lab');
    const spot = month.icm;
    const good = desk.validateStrategyWriteup(spot, VALID);
    const rowWith = (banked) => ({
        id: 'row-1',
        issue_period: '2026-12',
        section: 'strategy_spot',
        source_type: 'strategy_spot',
        source_id: spot.slug,
        headline: spot.title,
        deck: spot.situation,
        editorial_score: 90,
        metadata_json: { slug: spot.slug, strategyDesk: banked },
    });
    const pages = (rows) => {
        const manifest = buildMagazineManifestFromVault({ issuePeriod: '2026-12', vaultItems: rows });
        const { manifest: fitted, report } = runMagazineQualityGate(manifest, { vaultItems: rows, now: new Date('2026-12-22T12:00:00Z') });
        const strategyBlocks = report.blocking.filter((b) => [26, 27, 28, 29, 30, 31].includes(Number(b.page ?? b.pageNumber)));
        assert.deepEqual(strategyBlocks, [], 'the Strategy Lab passes the gate');
        assert.equal(fitted.pages.length, 48, 'still 48 pages');
        return { setup: fitted.pages.find((p) => p.pageNumber === 28), verdict: fitted.pages.find((p) => p.pageNumber === 29) };
    };

    const written = pages([rowWith(good)]);
    assert.equal(written.verdict.headline, VALID.headline, 'the desk headline prints');
    assert.deepEqual(written.verdict.paragraphs, [...VALID.analysis, `Key Takeaway: ${VALID.takeaway}`]);
    assert.equal(written.setup.paragraphs[1], VALID.lead, 'the desk lead prints under the situation');
    assert.equal(written.setup.kind, 'strategy_icm');

    for (const bad of [
        { ...good, analysis: [`${VALID.analysis[0]} The big blind calls 61% of the time.`] },
        { ...good, source: 'an-older-spot' },
        null,
    ]) {
        const fallback = pages([rowWith(bad)]);
        assert.equal(fallback.verdict.headline, `Tournament ${spot.verdictLabel}: ${spot.solverFrequency}`, 'the verdict headline falls back');
        assert.equal(fallback.verdict.paragraphs[0], spot.evSummary, 'the catalog explanation prints');
        assert.equal(fallback.setup.paragraphs[1], spot.setupNote, "the source's own note prints under the situation");
        assert.ok(!JSON.stringify(fallback).includes('61%'), 'the invented figure never prints');
    }

    // A spot without a frequency prints no verdict number (never a made-up one).
    const trainerMonth = Array.from({ length: 30 }, (_, i) => periodAt(i)).find((p) => strategySpotsForPeriod(p).nlh.verdictLabel === 'Trainer Verdict');
    const m = buildMagazineManifestFromVault({ issuePeriod: trainerMonth, vaultItems: [] });
    const verdict = m.pages.find((p) => p.pageNumber === 27);
    assert.equal(verdict.spot.solverPct, null, 'no verdict percentage for a trainer spot');
    assert.ok(!/%/.test(verdict.headline));
});

test('STRAT 5: a re-harvest keeps the banked write-up, and the harvest stages the month\'s lane spots', async () => {
    const { mergePreservedFlags } = await import('../src/lib/magazine/vaultHarvester.mjs');
    const spot = strategySpotBySlug(SPOT_SLUG);
    const staged = catalog.buildStrategySpotVaultRow(spot, { period: '2026-12', cardImageUrl: '/x' });
    const banked = { headline: 'Kept', source: 'abc' };
    const prev = { ...staged, metadata_json: { ...staged.metadata, strategyDesk: banked } };
    const merged = mergePreservedFlags(staged, new Map([[`strategy_spot::${spot.slug}`, prev]]));
    assert.deepEqual(merged.metadata_json.strategyDesk, banked, 'the write-up survives the re-harvest');
    const src = read('src/lib/magazine/vaultHarvester.mjs');
    assert.match(src, /for \(const spot of Object\.values\(strategySpotsForPeriod\(period\)\)\)/, 'the harvest stages the month\'s lane spots');
    assert.doesNotMatch(src, /SPOT_OF_THE_WEEK_CATALOG\.filter/, 'the harvest no longer hashes into the Weekly Wire catalog');
    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /strategySpotsForPeriod\(period\)/, 'the compiler prints the month\'s lane spots');
    assert.match(compiler, /String\(v\.source_id \|\| ''\) === spot\.slug/, 'the compiler matches the vault row by slug, never the first row');
});

test('STRAT 6: the daily refresh runs the Strategy Desk, banks what passes and reports its errors to the watchdog', async () => {
    const spots = Object.values(strategySpotsForPeriod('2026-12'));
    const updates = [];
    const upserts = [];
    const fakeSb = (rows) => ({
        from: () => {
            const q = {
                select: () => q,
                eq: (col, val) => {
                    if (q._update) {
                        updates.push({ id: val, patch: q._update });
                        return Promise.resolve({ error: null });
                    }
                    return q;
                },
                in: () => q,
                limit: async () => ({ data: rows, error: null }),
                update: (patch) => {
                    q._update = patch;
                    return q;
                },
            };
            return q;
        },
    });
    const icm = spots.find((s) => s.slug === SPOT_SLUG);
    const asked = [];
    const writer = async ({ user }) => {
        asked.push(user);
        if (/push-fold-10bb-btn-k5o/.test(user)) return JSON.stringify({ spots: [{ slug: icm.slug, ...VALID }] });
        return JSON.stringify({ spots: [{ slug: spots[0].slug, ...VALID, headline: 'Bad', answerKey: 'Z' }] });
    };
    const rows = [{ id: 'row-icm', source_id: icm.slug, metadata_json: { slug: icm.slug } }];
    const out = await desk.runStrategyDesk(fakeSb(rows), { period: '2026-12', apiKey: 'k', writer, upsertRows: async (_sb, r) => upserts.push(...r) });
    assert.equal(out.queued, 3);
    assert.equal(out.written, 1, 'the valid write-up is banked');
    assert.equal(asked.filter((u) => u.includes(icm.slug)).length, 1, 'a write-up that passed is not asked for again');
    assert.ok(asked.every((u) => spots.filter((x) => u.includes(`"slug":"${x.slug}"`)).length === 1), 'one spot a call');
    assert.ok(asked.some((u) => /answer does not match the spot/.test(u)), 'a refused one goes back with its problem');
    assert.equal(out.rejected, 2);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].id, 'row-icm');
    assert.equal(updates[0].patch.metadata_json.strategyDesk.headline, VALID.headline);
    assert.equal(updates[0].patch.metadata_json.slug, icm.slug, 'the rest of the row is kept');
    assert.deepEqual(out.errors, [], 'a partial refusal is not an error');

    // A month already written is not written again.
    const done = await desk.runStrategyDesk(
        fakeSb([...rows.map((r) => ({ ...r, metadata_json: { strategyDesk: desk.validateStrategyWriteup(icm, VALID) } }))]),
        { period: '2026-12', apiKey: 'k', writer: async () => JSON.stringify({ spots: [] }) }
    );
    assert.equal(done.queued, 2);

    const noKey = await desk.runStrategyDesk(fakeSb([]), { period: '2026-12', apiKey: '' });
    assert.deepEqual(noKey.errors, ['writer key missing']);
    const failing = await desk.runStrategyDesk(fakeSb([]), { period: '2026-12', apiKey: 'k', writer: async () => { throw new Error('writer answered 529'); } });
    assert.match(failing.errors[0], /writer: writer answered 529/);
    const allRefused = await desk.runStrategyDesk(fakeSb([]), { period: '2026-12', apiKey: 'k', writer: async () => '{"spots":[]}' });
    assert.match(allRefused.errors[0], /all 3 write-ups refused/);

    const { dailyRefreshFailure, writerRefusal } = await import('../src/lib/magazine/magazineWatchdog.mjs');
    assert.match(writerRefusal({ strategy: failing }), /writer answered 529/);
    assert.equal(dailyRefreshFailure({ strategy: out, liveDraft: {} }), '');

    const api = read('pages/api/news/magazine.js');
    const body = api.slice(api.indexOf('export async function runDailyMagazineRefresh('), api.indexOf('export async function releaseMonthlyIssue('));
    assert.match(body, /deps\.runStrategyDesk \|\| runStrategyDesk/);
    assert.ok(body.indexOf('strategyDesk(sb, { period })') < body.indexOf('compile(sb'), 'the desk writes before the rebuild prints');
    assert.match(body, /return \{ featureWire, ownWords, strategy, liveDraft \}/);
});

test('STRAT 8: the desk asks for what fits, and a refused write-up goes back once with what to correct', async () => {
    // On 2026-12-24 the desk asked for up to 90 words in 410 characters, and refused all three it got.
    const longest = Number(desk.buildStrategyDeskPrompt([]).system.match(/45 to (\d+) words, never/)[1]);
    assert.ok(longest * 6.5 <= desk.STRATEGY_ANALYSIS_MAX_CHARS, 'the words asked for fit the characters allowed');
    assert.ok(longest >= 50);

    const icm = strategySpotBySlug(SPOT_SLUG);
    const banked = [];
    const others = Object.values(strategySpotsForPeriod('2026-12')).filter((s) => s.slug !== SPOT_SLUG);
    const q = { select: () => q, eq: (_c, v) => (q.patch ? (banked.push(v), (q.patch = null), Promise.resolve({ error: null })) : q), in: () => q, limit: async () => ({ data: [{ id: 'row', source_id: icm.slug, metadata_json: {} }], error: null }), update: (p) => ((q.patch = p), q) };
    const sb = { from: () => q };
    const long = { ...VALID, analysis: [`${VALID.analysis[0]} ${'More words here. '.repeat(30)}`] };
    const asks = [];
    const mine = () => asks.filter((u) => u.includes(icm.slug));
    const writer = (tick = () => {}) => async ({ user }) => {
        asks.push(user);
        tick();
        return JSON.stringify({ spots: [{ slug: icm.slug, ...(mine().length === 1 ? long : VALID) }] });
    };
    const out = await desk.runStrategyDesk(sb, { period: '2026-12', apiKey: 'k', writer: writer() });
    assert.equal(mine().length, 2, 'the corrected one is done');
    assert.match(mine()[1], /analysis length: \d+ words and \d+ characters, allowed 35 to 95 words and at most \d+ characters/, 'it is told what to correct');
    // The other two are never answered: asked, then corrected twice at most.
    for (const s of others) assert.equal(asks.filter((u) => u.includes(s.slug)).length, 3, s.slug);
    assert.equal(out.written, 1);
    assert.deepEqual(banked, ['row']);

    // A slow first answer leaves no time for a second.
    asks.length = 0;
    let now = 0;
    await desk.runStrategyDesk(sb, { period: '2026-12', apiKey: 'k', writer: writer(() => { now += 21_000; }), clock: () => now });
    assert.equal(asks.length, 3, 'each spot once');
});

test('STRAT 6b: runDailyMagazineRefresh calls the Strategy Desk and its errors fail the run (needs the API server packages)', async () => {
    const { dailyRefreshFailure, writerRefusal } = await import('../src/lib/magazine/magazineWatchdog.mjs');
    const { runDailyMagazineRefresh } = await import('../pages/api/news/magazine.js');
    const calls = [];
    const result = await runDailyMagazineRefresh(
        { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [] }) }) }) }) },
        { siteUrl: 'https://smarter.poker' },
        {
            runFeatureWire: async () => ({ errors: [] }),
            runOwnWordsDesk: async () => ({ errors: [] }),
            runStrategyDesk: async (_sb, opts) => {
                calls.push(opts);
                return { written: 0, errors: ['writer key missing'] };
            },
            compileMonthlyMagazineIssue: async () => ({ issue: { status: 'accumulating' }, qualityGate: { passed: true } }),
        }
    );
    assert.equal(calls.length, 1, 'the daily refresh runs the desk');
    assert.match(calls[0].period, /^\d{4}-\d{2}$/);
    assert.match(writerRefusal(result), /writer key missing/, 'its errors reach the writer alert');
});

test('STRAT 7: every pool spot gets a signed card picture, not the fallback', async () => {
    const { buildSpotCardImageUrl, verifySpotCardImageSignature } = await import('../src/lib/newsletter/emailImageProxy.mjs');
    for (const spot of MAGAZINE_STRATEGY_SPOTS) {
        const url = buildSpotCardImageUrl(spot.slug, { relative: true, secret: 'law-secret' });
        assert.doesNotMatch(url, /fallback=1/, `${spot.slug}: has its own card`);
        const sig = new URL(url, 'https://smarter.poker').searchParams.get('s');
        assert.equal(verifySpotCardImageSignature(spot.slug, sig, { secret: 'law-secret' })?.slug, spot.slug);
    }
});
