/**
 * Magazine autopilot laws (Dan, 2026-12-21: "THIS NEEDS TO BE A 100%
 * AUTOMATICALLY CREATED AND UPDATED MAGAZINE, THAT CAN BE VIEWED AND READ AT
 * ANY TIME, AND ON THE 1ST OF EVERY MONTH, IS 'PRINT READY'").
 *
 *   AUTO 1  The feature wire banks only notes that pass every release-note rule.
 *   AUTO 2  Banked notes reach the New On pages without printing a feature twice.
 *   AUTO 3  The Live Edition board is two rolling weeks in Central time.
 *   AUTO 4  The daily refresh rebuilds only an in-progress month and never publishes.
 *   AUTO 5  The press PDF has bleed, crop marks and the TrimBox and BleedBox a printer reads.
 *   AUTO 6  The Live Edition page and the newsstand strip read the board server-side.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const NOW = new Date('2026-12-21T13:00:00Z'); // 7 AM Central, Monday

const goodNote = {
    title: 'Send Kings Club Chips From A Messenger Chat',
    summary:
        'Members of Kings Club can now send chips to a friend straight from a direct Messenger conversation, with the balance shown before the transfer so nothing is sent by mistake.',
    writeup:
        'Sending chips to a friend used to mean leaving the conversation and finding the right player in the club. Now a Send Chips button sits in every direct Messenger conversation with a Kings Club member. Tap it, choose an amount and the balance you are sending from appears before you confirm, so a typo never moves the wrong amount. The chips arrive in the other player\u2019s club balance at once and both of you see a receipt in the chat. It is the fastest way to stake a friend into a tournament or settle up after a home game.',
    area: 'Club Arena',
    path: '/hub/messenger',
    prs: [{ repo: 'smarter-poker-world-hub', number: 4397 }],
};

function allowedMap(...prs) {
    return new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]));
}

test('AUTO 1: the feature wire keeps player-facing pull requests and banks only notes that pass every rule', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    const prs = [
        { repo: 'smarter-poker-world-hub', number: 1, title: 'feat(messenger): send chips from a chat', mergedAt: '2026-12-20T10:00:00Z', author: 'smarter-poker-autopilot[bot]' },
        { repo: 'smarter-poker-world-hub', number: 2, title: 'fix(trivia): beacon cap', mergedAt: '2026-12-20T10:00:00Z', author: 'Smarter-Poker' },
        { repo: 'smarter-poker-world-hub', number: 3, title: 'chore(rate-limits): register markers', mergedAt: '2026-12-20T10:00:00Z', author: 'Smarter-Poker' },
        { repo: 'smarter-poker-world-hub', number: 4, title: 'Bump next from 16.5.0 to 16.5.1', mergedAt: '2026-12-20T10:00:00Z', author: 'dependabot[bot]' },
        { repo: 'smarter-poker-world-hub', number: 5, title: 'feat(ops): record refusals in the digest', mergedAt: '2026-12-20T10:00:00Z', author: 'Smarter-Poker' },
        { repo: 'smarter-poker-world-hub', number: 6, title: 'News: the reader shows every story', mergedAt: '2026-12-20T10:00:00Z', author: 'Smarter-Poker' },
    ];
    const kept = W.prefilterPullRequests(prs).map((p) => p.number);
    assert.deepEqual(kept, [1, 6], 'features stay, even from the autopilot account; fixes, chores, bumps and ops work go');

    const pr = { repo: 'smarter-poker-world-hub', number: 4397, mergedAt: '2026-12-20T22:10:00Z' };
    const allowed = allowedMap(pr);
    const clean = W.validateReleaseNote(goodNote, allowed);
    assert.ok(clean, 'a note that follows every rule is kept');
    assert.equal(clean.id, 'rn-smarter-poker-world-hub-4397');
    assert.equal(clean.shippedOn, '2026-12-20');

    const bad = (patch) => W.validateReleaseNote({ ...goodNote, ...patch }, allowed);
    assert.equal(bad({ title: 'Send Kings Club Chips \u2014 From Messenger' }), null, 'no em dashes');
    assert.equal(bad({ summary: `${goodNote.summary} Worth $5.` }), null, 'no currency signs');
    assert.equal(bad({ writeup: `${goodNote.writeup} See https://example.com` }), null, 'no outside links');
    assert.equal(bad({ prs: [{ repo: 'smarter-poker-world-hub', number: 9999 }] }), null, 'never a pull request the run did not read');
    assert.equal(bad({ area: 'Casino' }), null, 'the area comes from the fixed list');
    assert.equal(bad({ path: 'https://smarter.poker/hub' }), null, 'the path is an in-app route');
    assert.equal(bad({ summary: 'Too short to say anything.' }), null, 'a summary runs 20 to 40 words');
    assert.equal(bad({ title: 'x'.repeat(70) }), null, 'titles stay under 60 characters');
    // 2026-12-25: notes explained the machinery, one of them the phone abuse check.
    for (const line of ['It caches the verdict per SHA-256 phone hash.', 'Lookup errors fail open.', 'Each page carries JSON-LD.', 'Staff can view the VIP funnel by week.', 'It returns voip_not_allowed.', 'Prices come from the server.']) {
        assert.equal(bad({ writeup: `${goodNote.writeup} ${line}` }), null, line);
    }
    assert.equal(W.behindTheScenes({ writeup: 'Tap the card to see your saved hands, notes and VIP price, then share the hand with a friend.' }), '');
    const machinery = W.releaseNoteVaultRow({ ...clean, writeup: `${clean.writeup} Staff can view the funnel.` });
    assert.equal(W.releaseNotesFromVault([machinery]).length, 0, 'one already banked does not print');
    assert.equal(W.releaseNotesFromVault([W.releaseNoteVaultRow(clean)]).length, 1);
    assert.match(W.buildFeatureWirePrompt([]).system, /Never say how it works behind the scenes/);

    const row = W.releaseNoteVaultRow(clean, 'https://smarter.poker');
    assert.equal(row.section, 'platform_highlight');
    assert.equal(row.source_type, 'release_note');
    assert.equal(row.issue_period, '2026-12');
    assert.equal(row.canonical_url, 'https://smarter.poker/hub/messenger');
    assert.deepEqual(row.metadata_json.prs, [{ repo: 'smarter-poker-world-hub', number: 4397 }]);

    // A writer answer wrapped in prose still parses; garbage yields nothing.
    assert.equal(W.parseWriterJson('Here you go {"notes":[{"title":"A"}]} thanks').length, 1);
    assert.deepEqual(W.parseWriterJson('no json here'), []);

    // End to end with a fake GitHub, writer and vault: banks one note, sends nothing else anywhere.
    const calls = [];
    const fetchImpl = async (url, opts = {}) => {
        calls.push(String(url));
        if (/\/pulls\/4397\/files/.test(String(url))) {
            return { ok: true, json: async () => [{ filename: 'pages/hub/messenger.js' }, { filename: '__tests__/messenger.test.mjs' }] };
        }
        if (String(url) === 'https://smarter.poker/hub/messenger') return { ok: true, status: 200 };
        if (String(url).startsWith('https://api.github.com/search/')) {
            return {
                ok: true,
                json: async () => ({
                    items: [
                        { number: 4397, title: 'Send Kings Club chips from a direct Messenger conversation', body: '', user: { login: 'Smarter-Poker' }, labels: [], pull_request: { merged_at: '2026-12-20T22:10:00Z' } },
                        { number: 4398, title: 'fix(trivia): beacon', body: '', user: { login: 'Smarter-Poker' }, labels: [], pull_request: { merged_at: '2026-12-20T22:10:00Z' } },
                    ],
                }),
            };
        }
        if (String(url) === 'https://api.anthropic.com/v1/messages') {
            const sent = JSON.parse(opts.body);
            assert.match(sent.messages[0].content, /"number":4397/);
            assert.doesNotMatch(sent.messages[0].content, /"number":4398/, 'a fix never reaches the writer');
            return { ok: true, json: async () => ({ content: [{ type: 'text', text: JSON.stringify({ notes: [goodNote, { ...goodNote, title: 'Dup \u2014 Note' }] }) }] }) };
        }
        throw new Error(`unexpected fetch ${url}`);
    };
    const sb = { from: () => ({ select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: [] }) }) }) }) }) };
    let banked = [];
    const summary = await W.runFeatureWire(sb, {
        now: NOW,
        repos: [W.FEATURE_WIRE_REPOS[0]],
        token: 't',
        apiKey: 'k',
        fetchImpl,
        upsert: async (_sb, rows) => {
            banked = rows;
            return { upsertedCount: rows.length };
        },
    });
    assert.equal(summary.since, '2026-12-19');
    assert.equal(summary.banked, 1);
    assert.equal(summary.dropped, 1, 'the dashed note is dropped, never repaired');
    assert.equal(banked[0].source_id, 'rn-smarter-poker-world-hub-4397');
    assert.ok(calls.every((u) => u.startsWith('https://api.github.com/') || u === 'https://api.anthropic.com/v1/messages' || u === 'https://smarter.poker/hub/messenger'));
});

test('AUTO 2: banked notes join the registry on the New On pages and a feature never prints twice', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    const registry = [{ id: 'reg', shippedOn: '2026-12-10', area: 'Training', title: 'Registry Entry', summary: 's', path: '/hub/training', prs: [{ repo: 'smarter-poker-world-hub', number: 10 }] }];
    const vault = [
        { source_type: 'release_note', source_id: 'rn-a', headline: 'Banked Entry', deck: 'd', body_text: 'w', metadata_json: { shippedOn: '2026-12-20', area: 'Club Arena', path: '/hub/messenger', prs: [{ repo: 'smarter-poker-world-hub', number: 11 }] } },
        { source_type: 'release_note', source_id: 'rn-b', headline: 'Already In Registry', deck: 'd', body_text: 'w', metadata_json: { shippedOn: '2026-12-10', area: 'Training', path: '/hub/training', prs: [{ repo: 'smarter-poker-world-hub', number: 10 }] } },
        { source_type: 'release_note', source_id: 'rn-c', headline: 'Excluded', is_excluded: true, metadata_json: { shippedOn: '2026-12-20', prs: [{ repo: 'x', number: 1 }] } },
    ];
    const merged = W.mergeReleaseNotes(registry, W.releaseNotesFromVault(vault));
    assert.deepEqual(merged.map((n) => n.id), ['reg', 'rn-a']);

    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /notes: mergeReleaseNotes\(RELEASE_NOTES, releaseNotesFromVault\(activeItems\)\)/);
    assert.match(compiler, /item\.source_type !== RELEASE_NOTE_SOURCE_TYPE/, 'banked notes stay off the platform highlight pages');
});

test('AUTO 3: the Live Edition board is the past seven days and the next seven, in Central time', async () => {
    const B = await import('../src/lib/magazine/magazineWeekBoard.mjs');
    assert.equal(B.centralDay(new Date('2026-12-21T05:30:00Z')), '2026-12-20', 'before 6 AM UTC it is still yesterday in Chicago');
    assert.deepEqual(B.weekBoardPeriods(NOW), ['2026-12', '2027-01']);
    const rows = [
        { id: 'n1', section: 'news_brief', headline: 'WPT World Championship Final', deck: 'A long deck. With two sentences.', editorial_score: 90, captured_at: '2026-12-20T12:00:00Z', metadata_json: { publishedAt: '2026-12-20T10:00:00Z', byline: 'PokerNews' }, canonical_url: 'https://www.pokernews.com/x', vaulted_image_url: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/x.jpg' },
        { id: 'n2', section: 'news_brief', headline: 'WPT World Championship Final', editorial_score: 80, captured_at: '2026-12-20T12:00:00Z', metadata_json: { publishedAt: '2026-12-20T10:00:00Z' } },
        { id: 'n3', section: 'news_brief', headline: 'Old News', editorial_score: 99, captured_at: '2026-12-01T12:00:00Z', metadata_json: { publishedAt: '2026-12-01T10:00:00Z' } },
        { id: 'n4', section: 'news_brief', headline: 'Excluded', is_excluded: true, editorial_score: 99, captured_at: '2026-12-20T12:00:00Z', metadata_json: {} },
        { id: 's1', section: 'series_calendar', headline: 'Holiday Classic', metadata_json: { startDate: '2026-12-26', endDate: '2027-01-01', venueName: 'Three Rivers', city: 'Kennewick', state: 'WA' } },
        { id: 's2', section: 'series_calendar', headline: 'Already Over', metadata_json: { startDate: '2026-12-01', endDate: '2026-12-10' } },
        { id: 's3', section: 'series_calendar', headline: 'Too Far Out', metadata_json: { startDate: '2027-01-15' } },
        { id: 'r1', section: 'tournament_result', headline: 'Sunday 200 Deep Stack', deck: '152,800 Chips awarded.', captured_at: '2026-12-21T06:45:00Z', metadata_json: { startTime: '2026-12-20T19:00:00Z' } },
    ];
    const notes = [
        { id: 'new', shippedOn: '2026-12-20', area: 'Club Arena', title: 'New This Week', summary: 's', path: '/hub/messenger', prs: [{}] },
        { id: 'older', shippedOn: '2026-12-08', area: 'Training', title: 'Earlier This Month', summary: 's', path: '/hub/training', prs: [{}] },
    ];
    const board = B.buildWeekBoard({ vaultItems: rows, releaseNotes: notes, now: NOW });
    assert.equal(board.thisWeek.rangeLabel, 'Dec 15 To Dec 21');
    assert.equal(board.nextWeek.rangeLabel, 'Dec 22 To Dec 28');
    assert.equal(board.issue.nextIssueDateLabel, 'January 1');
    assert.deepEqual(board.thisWeek.news.map((n) => n.id), ['n1'], 'one copy of a story, nothing older than a week, nothing excluded');
    assert.deepEqual(board.thisWeek.results.map((r) => r.id), ['r1']);
    assert.deepEqual(board.thisWeek.features.map((f) => f.id), ['new']);
    assert.equal(board.thisWeek.featuresFallback, false);
    assert.deepEqual(board.nextWeek.series.map((s) => s.id), ['s1']);
    assert.equal(board.nextWeek.series[0].dateLabel, 'Dec 26 To Jan 1');

    const quiet = B.buildWeekBoard({ vaultItems: [], releaseNotes: [notes[1]], now: NOW });
    assert.equal(quiet.thisWeek.featuresFallback, true, 'a quiet week shows the month\u2019s latest features instead of nothing');
    assert.deepEqual(quiet.thisWeek.features.map((f) => f.id), ['older']);
});

test('AUTO 4: the daily refresh rebuilds only an in-progress month, as a private draft, and never publishes', async () => {
    const api = read('pages/api/news/magazine.js');
    const start = api.indexOf("if (action === 'daily_refresh')");
    const block = api.slice(start, api.indexOf("if (action === 'monthly_release')", start));
    assert.match(block, /auth\.kind !== 'cron' && auth\.kind !== 'admin'/);
    assert.match(block, /published: false/);
    assert.doesNotMatch(block, /publishCompiledIssue|sendEmail/, 'the daily refresh never publishes or emails');

    const { runDailyMagazineRefresh } = await import('../pages/api/news/magazine.js');
    const sbWith = (rows) => ({ from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: rows }) }) }) }) });
    const compiled = [];
    const deps = {
        runFeatureWire: async () => ({ banked: 2 }),
        runOwnWordsDesk: async () => ({ retold: 0, errors: [] }),
        runStrategyDesk: async () => ({ written: 0, errors: [] }),
        compileMonthlyMagazineIssue: async (_sb, opts) => {
            compiled.push(opts);
            return { issue: { status: opts.status }, qualityGate: { passed: true } };
        },
    };
    const fresh = await runDailyMagazineRefresh(sbWith([]), { siteUrl: 'https://smarter.poker' }, deps);
    assert.equal(fresh.liveDraft.rebuilt, true);
    assert.equal(compiled[0].status, 'accumulating', 'the in-progress month stays a private draft');
    for (const status of ['review', 'published']) {
        const left = await runDailyMagazineRefresh(sbWith([{ id: 'x', status }]), { siteUrl: 'https://smarter.poker' }, deps);
        assert.equal(left.liveDraft.rebuilt, false, `a month in ${status} is left alone`);
    }
    assert.equal(compiled.length, 1);
    assert.doesNotMatch(
        api.slice(api.indexOf('export async function runDailyMagazineRefresh('), api.indexOf('export async function releaseMonthlyIssue(')),
        /publishCompiledIssue|sendEmail/
    );
});

test('AUTO 5: the press PDF puts every page on a sheet with bleed, crop marks, TrimBox and BleedBox', async () => {
    const { buildMagazineIssuePdfBuffer, extendBoxToBleed, PRESS_OFFSET_IN } = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    assert.deepEqual(extendBoxToBleed(0, 0, 8.375, 10.875), [-0.125, -0.125, 8.625, 11.125], 'a full-page fill runs into the bleed on every side');
    assert.deepEqual(extendBoxToBleed(1, 1, 2, 2), [1, 1, 2, 2], 'an inside box is untouched');
    assert.equal(PRESS_OFFSET_IN, 0.375);

    const manifest = { issuePeriod: '2026-12', issueNumber: 2, slug: '2026-12', title: 'Test', coverHeadline: 'Test Cover', pages: [] };
    const reader = (await buildMagazineIssuePdfBuffer(manifest, { embedImages: false })).toString('latin1');
    const press = (await buildMagazineIssuePdfBuffer(manifest, { embedImages: false, press: true })).toString('latin1');
    assert.match(reader, /\/MediaBox \[0 0 603\.?0* 783\.?0*\]/, 'the reader PDF stays at trim size');
    assert.doesNotMatch(reader, /\/TrimBox/);
    const pages = (press.match(/\/Type \/Page\b/g) || []).length;
    const trims = (press.match(/\/TrimBox \[27\.?0* 27\.?0* 630\.?0* 810\.?0*\]/g) || []).length;
    const bleeds = (press.match(/\/BleedBox \[18\.?0* 18\.?0* 639\.?0* 819\.?0*\]/g) || []).length;
    assert.ok(pages >= 4);
    assert.equal(trims, pages, 'every page names its trim');
    assert.equal(bleeds, pages, 'every page names its bleed');
    assert.match(press, /\/MediaBox \[0 0 657\.?0* 837\.?0*\]/, 'the sheet is trim plus bleed plus slug on every side');

    const route = read('pages/api/news/magazine-pdf.js');
    assert.match(route, /press: wantsPress/);
    assert.match(route, /if \(isPublishedIssue && !wantsPress\)/, 'the press file never replaces the cached reader PDF');
});

test('AUTO 6: the Live Edition page and the newsstand strip read the board on the server, published issues only', () => {
    const live = read('pages/hub/magazine/live.js');
    assert.match(live, /loadWeekBoard\(sb/);
    assert.match(live, /\.eq\('status', 'published'\)/, 'the page links only to a published issue');
    assert.doesNotMatch(live, /#(?:f5c518|ffd700|facc15|eab308|fbbf24|f59e0b|ffc107|d4af37)/i, 'no yellow or gold');
    const strip = read('src/components/magazine/MagazineLiveEditionStrip.js');
    assert.doesNotMatch(strip, /#(?:f5c518|ffd700|facc15|eab308|fbbf24|f59e0b|ffc107|d4af37)/i);
    const index = read('pages/hub/magazine/index.js');
    assert.match(index, /<MagazineLiveEditionStrip board=\{liveBoard\} \/>/);
    assert.match(index, /\.eq\('status', 'published'\)/);
});

// AUTO 7 (Dan, 2026-12-22: the Live Edition and its newsstand box were "too
// flat" for #SmarterDesign). Both are built from the shared #SmarterDesign
// pieces: one image header with the painted "?" and the return link above it,
// the chrome .sd-panel rim on every surface, chrome buttons, and inks from the
// approved palette only. A flat inline-styled rebuild cannot come back.
function hueOf(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 0.12) return null; // greys, navies and steels carry no hue worth judging
    let hue;
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    return (hue * 60 + 360) % 360;
}

test('AUTO 7: the Live Edition and the newsstand box are #SmarterDesign surfaces, never flat', () => {
    const live = read('pages/hub/magazine/live.js');
    const strip = read('src/components/magazine/MagazineLiveEditionStrip.js');
    const css = read('src/components/magazine/MagazineLive.module.css');
    assert.match(live, /<BankrollImageHeader\b/, 'the page has the one #SmarterDesign image header');
    assert.equal((live.match(/<BankrollImageHeader\b/g) || []).length, 1, 'exactly one image header');
    assert.match(live, /back=\{\{ href: '\/hub\/magazine'/, 'the return link sits above the header, through the back prop');
    assert.match(live, /className=\{`smarterdesign /, 'the page is scoped .smarterdesign');
    assert.ok((live.match(/sd-panel/g) || []).length >= 4, 'every section is a chrome .sd-panel surface');
    assert.match(live, /sd-button sd-primary/, 'the primary action is the cobalt chrome button');
    assert.match(strip, /sd-panel/);
    assert.match(strip, /sd-button sd-primary/);
    for (const [name, src] of [['live.js', live], ['strip', strip]]) {
        assert.doesNotMatch(src, /const PANEL = \{|const C = \{/, `${name}: no private inline palette or flat panel style`);
        assert.doesNotMatch(src, /Georgia|Times New Roman/, `${name}: titles use the #SmarterDesign condensed type`);
    }
    const hexes = [...live.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi), ...strip.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi), ...css.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)].map((m) => m[0]);
    const banned = hexes.filter((hex) => {
        const hue = hueOf(hex);
        return hue !== null && ((hue >= 20 && hue <= 70) || (hue >= 260 && hue <= 345));
    });
    assert.deepEqual(banned, [], 'no yellow, gold, amber, purple or pink ink');
    assert.doesNotMatch(css, /border:\s*1px solid #1b2c3d/, 'the old flat one-pixel rim is gone');
});

test('AUTO 8: a moved repository is followed, and a writer refusal keeps the provider\'s reason', async () => {
    // 2026-12-22, first scheduled run: Club Arena had moved to another GitHub
    // organisation, search answered 422 and the run lost every Club Arena
    // feature; the writer answered 400 and the run record could not say why.
    const W = await import('../src/lib/magazine/featureWire.mjs');
    const src = read('src/lib/security/providerAccountWatch.mjs');
    for (const r of W.FEATURE_WIRE_REPOS) {
        assert.ok(src.includes(`'${r.owner}/${r.repo}'`), `${r.owner}/${r.repo} is not where the account watch says our repositories live`);
    }

    const searched = [];
    const fetchImpl = async (url) => {
        const u = String(url);
        if (u === 'https://api.github.com/repos/Old-Owner/Club') return { ok: true, json: async () => ({ full_name: 'New-Owner/Club' }) };
        if (u.startsWith('https://api.github.com/search/')) {
            searched.push(decodeURIComponent(u));
            if (u.includes('Old-Owner')) return { ok: false, status: 422 };
            return { ok: true, json: async () => ({ items: [] }) };
        }
        throw new Error(`unexpected fetch ${u}`);
    };
    const sb = { from: () => ({ select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: [] }) }) }) }) }) };
    const summary = await W.runFeatureWire(sb, {
        now: new Date('2026-12-22T23:20:00Z'),
        repos: [{ owner: 'Old-Owner', repo: 'Club', key: 'club' }],
        apiKey: 'k',
        fetchImpl,
    });
    assert.deepEqual(summary.errors, [], 'the moved repository is searched where it lives now');
    assert.deepEqual(summary.moved, ['Old-Owner/Club is now New-Owner/Club']);
    assert.ok(searched.every((q) => q.includes('repo:New-Owner/Club')));

    // A failed resolve keeps the configured name, and a 422 says what it means.
    const errs = [];
    await W.fetchMergedPullRequests({ owner: 'Gone', repo: 'X', key: 'x', sinceDay: '2026-12-20', fetchImpl: async () => ({ ok: false, status: 422 }), errors: errs });
    assert.match(errs[0], /422 \(GitHub cannot search it: moved, renamed or private\)/);

    // The writer's refusal carries the provider's own type and message, never the key.
    const refusal = {
        ok: false,
        status: 400,
        text: async () => JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. key sk-ant-abc123' } }),
    };
    await assert.rejects(
        () => W.callWriter({ system: 's', user: 'u', apiKey: 'k', fetchImpl: async () => refusal }),
        (err) => {
            assert.match(err.message, /^feature wire writer answered 400 \(invalid_request_error: Your credit balance is too low/);
            assert.doesNotMatch(err.message, /sk-ant/);
            return true;
        }
    );
    await assert.rejects(() => W.callWriter({ system: 's', user: 'u', apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 529 }) }), /answered 529$/);
    // The reason survives into the run record.
    for (const f of ['src/lib/magazine/ownWords.mjs', 'src/lib/magazine/strategyDesk.mjs']) {
        assert.match(read(f), /summary\.errors\.push\(`writer: \$\{str\(err\?\.message \|\| err\)\.slice\(0, 240\)\}`\)/, f);
    }
});

test('AUTO 9: a later run catches up on what a failed run missed, GitHub slow-downs wait, and an admin can run the refresh now', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    const now = new Date('2026-12-23T11:20:00Z');
    // Normal: two days back. After a failed stretch: the day before the last clean read. Never past a week.
    assert.equal(W.featureWireSinceDay({ now }), '2026-12-21');
    assert.equal(W.featureWireSinceDay({ lastCleanAt: '2026-12-23T00:00:00Z', now }), '2026-12-21');
    assert.equal(W.featureWireSinceDay({ lastCleanAt: '2026-12-19T23:20:00Z', now }), '2026-12-18');
    assert.equal(W.featureWireSinceDay({ lastCleanAt: '2026-11-01T00:00:00Z', now }), '2026-12-16');
    assert.equal(W.featureWireSinceDay({ lastCleanAt: 'garbage', now }), '2026-12-21');

    // GitHub's rate limit stops the file reads and leaves the rest for the next run.
    const headers = (remaining) => ({ get: (k) => (k.toLowerCase() === 'x-ratelimit-remaining' ? remaining : null) });
    assert.equal(W.isGithubRateLimited({ status: 429, headers: headers(null) }), true);
    assert.equal(W.isGithubRateLimited({ status: 403, headers: headers('0') }), true);
    assert.equal(W.isGithubRateLimited({ status: 403, headers: headers('12') }), false, 'a real 403 is still a failure');
    let fileReads = 0;
    const items = [1, 2, 3].map((n) => ({ number: n, title: `Players can see thing ${n}`, body: '', user: { login: 'Smarter-Poker' }, labels: [], pull_request: { merged_at: '2026-12-22T10:00:00Z' } }));
    const fetchImpl = async (url) => {
        const u = String(url);
        if (u.startsWith('https://api.github.com/repos/') && !u.includes('/pulls/')) return { ok: true, json: async () => ({ full_name: 'Smarter-Poker/Smarter-Poker-World-Hub' }) };
        if (u.startsWith('https://api.github.com/search/')) return { ok: true, json: async () => ({ items }) };
        if (u.includes('/pulls/')) {
            fileReads += 1;
            if (fileReads === 1) return { ok: true, json: async () => [{ filename: 'docs/readme.md' }] };
            return { ok: false, status: 403, headers: headers('0') };
        }
        throw new Error(`unexpected fetch ${u}`);
    };
    const sb = { from: () => ({ select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: [] }) }) }) }) }) };
    const summary = await W.runFeatureWire(sb, { now, repos: [W.FEATURE_WIRE_REPOS[0]], apiKey: 'k', fetchImpl });
    assert.equal(fileReads, 2, 'the wire stops at the first rate-limit answer');
    assert.equal(summary.deferred, 2, 'two pull requests wait for the next run');
    assert.deepEqual(summary.errors, [], 'a slow-down after real progress is not a failed run');
    fileReads = 1; // the very first read is refused
    const none = await W.runFeatureWire(sb, { now, repos: [W.FEATURE_WIRE_REPOS[0]], apiKey: 'k', fetchImpl });
    assert.match(none.errors.join(' '), /github rate limit: none of 3 pull requests could be checked/);

    // The refresh reads the last clean run and passes the catch-up day to the wire.
    const api = read('pages/api/news/magazine.js');
    const run = api.slice(api.indexOf('export async function runDailyMagazineRefresh('), api.indexOf('export async function releaseMonthlyIssue('));
    assert.match(run, /featureWireSinceDay\(\{ lastCleanAt: meta\?\.feature_wire_ok_at \|\| meta\?\.writer_down_since \|\| meta\?\.last_success_at/);
    assert.match(run, /wire\(sb, \{ now, sinceDay, registry: RELEASE_NOTES, siteUrl \}\)/);
    assert.match(api, /recordMagazineRun\(sb, DAILY_JOB, \{ failure, writerError, startedMs, meta: \{ \.\.\.\(wireClean \? \{ feature_wire_ok_at:/);
    const watchdog = read('src/lib/magazine/magazineWatchdog.mjs');
    assert.match(watchdog, /metadata: \{ \.\.\.meta, \.\.\.\(extra && typeof extra === 'object' \? extra : \{\}\), \.\.\.\(failure \? \{\} : \{ last_success_at: at \}\) \}/);

    // Run-now: the Magazine Studio posts the same daily_refresh action through the
    // admin route's own access check, and shows the run's own failure text.
    const admin = read('pages/admin/newsletter.js');
    assert.match(admin, /onClick=\{\(\) => runMagazineAction\('daily_refresh'\)\}/);
    assert.match(admin, /Run Daily Refresh Now/);
    assert.match(admin, /Daily Refresh Did Not Finish: \$\{body\.failure\}/);
    const block = api.slice(api.indexOf("if (action === 'daily_refresh')"), api.indexOf("if (action === 'monthly_release')"));
    assert.match(block, /auth\.kind !== 'cron' && auth\.kind !== 'admin'/, 'only the scheduler or a signed-in administrator can run it');
});

test('AUTO 10: the 1st retells the closing month itself before it compiles, and a held release gets a same-day second try', async () => {
    // The 1st's own daily refreshes work on the new month, so stories from the
    // closing month's last evening were never retold, printed in an outlet's
    // words, and the quality gate held the whole issue.
    const { releaseMonthlyIssue } = await import('../pages/api/news/magazine.js');
    const order = [];
    const deps = {
        harvestMonthlyMagazineVault: async (_sb, o) => { order.push(`harvest:${o.issuePeriod}`); },
        runOwnWordsDesk: async (_sb, o) => { order.push(`ownWords:${o.period}`); return { retold: 3, errors: [] }; },
        runStrategyDesk: async (_sb, o) => { order.push(`strategy:${o.period}`); return { written: 1, errors: [] }; },
        compileMonthlyMagazineIssue: async (_sb, o) => { order.push(`compile:${o.issuePeriod}`); return { issue: { status: 'review' }, qualityGate: { passed: true } }; },
        notifyAdminsDraftReady: async () => 0,
        publishCompiledIssue: async (_sb, o) => { order.push(`publish:${o.issuePeriod}:${o.sendEmail}`); return { issue: { status: 'published' } }; },
    };
    const out = await releaseMonthlyIssue({}, { issuePeriod: '2026-12', siteUrl: 'https://smarter.poker' }, deps);
    assert.deepEqual(order, ['harvest:2026-12', 'ownWords:2026-12', 'strategy:2026-12', 'compile:2026-12', 'publish:2026-12:false']);
    assert.equal(out.released, true);
    assert.equal(out.desks.ownWords.retold, 3);

    // A desk that throws never stops the release from compiling (the gate decides).
    order.length = 0;
    await releaseMonthlyIssue({}, { issuePeriod: '2026-12' }, { ...deps, runOwnWordsDesk: async () => { throw new Error('writer down'); } });
    assert.deepEqual(order, ['harvest:2026-12', 'strategy:2026-12', 'compile:2026-12', 'publish:2026-12:false']);

    const cronPy = read('scripts/openclaw-cron-dispatcher.py');
    assert.match(cronPy, /\(['"]\/api\/news\/magazine\?action=monthly_release['"],\s*dict\(day=1,\s*hour=15,\s*minute=0\)\)/);
    assert.match(cronPy, /\(['"]\/api\/news\/magazine\?action=monthly_release['"],\s*dict\(day=1,\s*hour=23,\s*minute=40\)\)/, 'a same-day second try after the evening refresh');
});

test('AUTO 11: a backup writer takes over when the main one turns work away, for every desk', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    const noCredit = { ok: false, status: 400, text: async () => JSON.stringify({ error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }) };
    const main = (body) => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: body }] }) });
    const backup = (body) => ({ ok: true, json: async () => ({ choices: [{ message: { content: body } }] }) });
    const run = async (answers, extra = {}) => {
        const calls = [];
        const fetchImpl = async (url, init) => {
            calls.push({ host: new URL(url).host, body: JSON.parse(init.body), headers: init.headers });
            const next = answers[calls.length - 1];
            if (next instanceof Error) throw next;
            return next;
        };
        const out = await W.callWriter({ system: 'rules', user: 'text', apiKey: 'main-key', backupKey: 'backup-key', fetchImpl, ...extra }).then((text) => ({ text }), (error) => ({ error: error.message }));
        return { ...out, calls };
    };

    const healthy = await run([main('A')]);
    assert.equal(healthy.text, 'A');
    assert.equal(healthy.calls.length, 1, 'a healthy main writer never spends on the backup');

    const covered = await run([noCredit, backup('B')]);
    assert.equal(covered.text, 'B');
    assert.deepEqual(covered.calls.map((c) => c.host), ['api.anthropic.com', 'api.x.ai']);
    assert.deepEqual(covered.calls[1].body.messages, [{ role: 'system', content: 'rules' }, { role: 'user', content: 'text' }], 'the backup gets the same rules');
    assert.equal(covered.calls[1].headers.Authorization, 'Bearer backup-key');
    assert.doesNotMatch(JSON.stringify(covered.calls[1]), /main-key/, 'one provider never sees the other key');

    const { writerProblem, writerRefusal } = await import('../src/lib/magazine/magazineWatchdog.mjs');
    const both = await run([noCredit, { ok: false, status: 403, text: async () => 'no xai-secret1' }]);
    assert.match(both.error, /answered 400 .*credit balance is too low.*; backup: .*answered 403/);
    assert.doesNotMatch(both.error, /xai-secret1/);
    assert.equal(writerProblem(both.error).kind, 'writer_credit', 'the alert still names the main account');
    assert.ok(writerRefusal({ ownWords: { errors: [`writer: ${both.error}`] } }));

    const empty = await run([noCredit, backup('')]);
    assert.match(empty.error, /backup: .*returned no text/);
    const none = await run([noCredit], { backupKey: '' });
    assert.equal(none.calls.length, 1);
    const slow = await run([new Error('The operation was aborted due to timeout')]);
    assert.equal(slow.calls.length, 1, 'a timeout is not doubled');

    // No desk calls a provider by itself, so none can miss the backup.
    for (const f of ['ownWords.mjs', 'strategyDesk.mjs']) {
        const src = read(`src/lib/magazine/${f}`);
        assert.match(src, /writer = callWriter/);
        assert.doesNotMatch(src, /api\.anthropic\.com|api\.x\.ai/);
    }
});

test('AUTO 13: a refresh written by the backup finishes inside the five minutes it has', async () => {
    const wire = read('src/lib/magazine/featureWire.mjs');
    const body = wire.slice(wire.indexOf('async function callBackupWriter'), wire.indexOf('async function callMainWriter'));
    assert.match(body, /reasoning_effort: 'low'/, 'a short reasoning step: none missed the lengths asked for, the default ran out of time');
    assert.match(read('src/lib/magazine/ownWords.mjs'), /batch = 2, lanes = 8/, 'two stories a call: six at once were all cut short');
    const callMs = Number(body.match(/AbortSignal\.timeout\(([\d_]+)\)/)[1].replace(/_/g, ''));
    const api = read('pages/api/news/magazine.js');
    const startMs = Number(api.match(/limit: 48, startWithinMs: ([\d_]+)/)[1].replace(/_/g, ''));
    const limitMs = Number(api.match(/maxDuration: (\d+)/)[1]) * 1000;
    const correctMs = Number(read('src/lib/magazine/strategyDesk.mjs').match(/correctWithinMs = ([\d_]+)/)[1].replace(/_/g, ''));
    // Feature wire, then own words (last batch starts at startMs), then strategy (a correction
    // starts only within correctMs), then about 40 s of rebuild.
    assert.ok(callMs + startMs + callMs + correctMs + callMs + 40_000 < limitMs, 'the slowest refresh still finishes');

    const { runOwnWordsDesk } = await import('../src/lib/magazine/ownWords.mjs');
    const rows = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, issue_period: '2026-12', section: 'news_brief', source_type: 'poker_news', headline: `Outlet Story ${i}`, deck: 'x', body_text: 'x', metadata_json: { byline: 'An Outlet' } }));
    const chain = { select: () => chain, eq: () => chain, limit: async () => ({ data: rows, error: null }), update: () => ({ eq: async () => ({ error: null }) }) };
    const sb = { from: () => chain };
    const run = async (writer, opts = {}) => runOwnWordsDesk(sb, { period: '2026-12', apiKey: 'k', limit: 30, batch: 6, lanes: 3, writer, ...opts });

    let open = 0;
    let most = 0;
    let calls = 0;
    const seen = await run(async ({ user }) => {
        if (/These versions were refused/.test(user)) return '{"stories":[]}';
        calls += 1;
        most = Math.max(most, ++open);
        await new Promise((r) => setTimeout(r, 5));
        open -= 1;
        return '{"stories":[]}';
    });
    assert.equal(calls, 5, 'every batch is asked once');
    assert.equal(most, 3, 'three side by side');
    assert.equal(seen.waiting, 0);

    let now = 0;
    const late = await run(async () => { now += 30_000; return '{"stories":[]}'; }, { lanes: 1, startWithinMs: 50_000, clock: () => now });
    assert.equal(late.waiting, 24, 'one batch and its correction ran; the rest wait for the next run');
    assert.deepEqual(late.errors, []);

    const refused = await run(async () => { throw new Error('feature wire writer answered 400'); });
    assert.equal(refused.errors.length, 1, 'one refusal is reported once');
});

// Dan, 2026-12-24 ("FIX AND FINISH EVERYTHING THAT IS STILL NEEDED WITH THE
// MAGAZINE"): the backup must also cover a missing main key, every desk must
// run when only the backup has a key, and the daily record must say when the
// backup carried the work, so an empty main account is never hidden.
test('AUTO 12: the backup covers a missing main key, and the run record names it', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    W.takeBackupWriterUses();
    const calls = [];
    const fetchImpl = async (url) => {
        calls.push(new URL(url).host);
        return { ok: true, json: async () => ({ choices: [{ message: { content: 'B' } }] }) };
    };
    const text = await W.callWriter({ system: 's', user: 'u', apiKey: '', backupKey: 'backup-key', fetchImpl });
    assert.equal(text, 'B');
    assert.deepEqual(calls, ['api.x.ai'], 'no request goes to the main writer without a key');
    const used = W.takeBackupWriterUses();
    assert.equal(used.uses, 1);
    assert.match(used.reason, /main writer key missing/);
    assert.equal(W.takeBackupWriterUses().uses, 0, 'the count starts again each run');

    assert.equal(W.hasWriterKey('', { XAI_API_KEY: 'x' }), true);
    assert.equal(W.hasWriterKey('', {}), false);
    for (const f of ['featureWire.mjs', 'ownWords.mjs', 'strategyDesk.mjs']) {
        const src = read(`src/lib/magazine/${f}`);
        assert.doesNotMatch(src, /if \(!apiKey\) \{\s*summary\.errors\.push\('writer key missing'\)/, `${f} runs when only the backup has a key`);
        assert.match(src, /hasWriterKey\(apiKey\)/);
    }
    const route = read('pages/api/news/magazine.js');
    assert.match(route, /const backup = takeBackupWriterUses\(\);/);
    assert.match(route, /writer_backup: writerBackup/, 'the daily record names the backup when it carried the work');
});

test('AUTO 14: a feature told in machinery is told again, from the day it shipped, for one week', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    const row = (shippedOn, body_text) => ({ source_id: 'rn-x-7', headline: goodNote.title, deck: goodNote.summary, body_text, metadata_json: { shippedOn, prs: [{ repo: W.FEATURE_WIRE_REPOS[0].key, number: 7 }] } });
    const run = async (data) => {
        const q = { select: () => q, eq: () => q, in: () => q, limit: async () => ({ data }) };
        return W.runFeatureWire({ from: () => q }, { now: new Date('2026-12-25T12:00:00Z'), sinceDay: '2026-12-24', repos: [W.FEATURE_WIRE_REPOS[0]], token: 't', apiKey: 'k', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ items: [], full_name: 'o/r' }) }) });
    };
    const machinery = `${goodNote.writeup} Staff can view the funnel.`;
    assert.equal((await run([row('2026-12-21', machinery)])).since, '2026-12-21');
    assert.equal((await run([row('2026-12-21', goodNote.writeup)])).since, '2026-12-24', 'a good note stays told');
    assert.equal((await run([row('2026-12-10', machinery)])).since, '2026-12-24', 'never further back than a week');
});
