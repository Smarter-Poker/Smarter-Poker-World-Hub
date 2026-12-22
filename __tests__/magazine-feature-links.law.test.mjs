/**
 * Magazine feature links and player stories laws (Dan, 2026-12-22).
 *
 * PART A: every New On Smarter.Poker entry links into its feature. The web
 * edition shows a #SmarterDesign button tagged magazine_web (never mag_qr,
 * MAG LAW 23); the print proof and the PDF print a QR code of at least 0.6 in
 * beside each entry, with its short address. Only a player page on
 * smarter.poker gets a QR code: never an outside site, a staff page or the
 * magazine itself.
 *
 * PART B: a player story (Club Champion, the player behind the Hand Of The
 * Month) prints only with the player's permission: the compiler attaches only
 * granted stories, the manifest keeps only granted stories, the page and the
 * PDF print only what the manifest's playerStories hold, and a withdrawal
 * after the compile takes the story out of every server read.
 *
 * Run: node --test __tests__/magazine-feature-links.law.test.mjs
 * The built-PDF case needs jspdf; where it is not installed it is skipped and
 * CI runs it (the same convention as magazine-pdf-photos P6).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const PERIOD = '2026-12';
const HUMAN_A = '11111111-1111-4111-8111-111111111111';

const links = await import('../src/lib/magazine/magazineFeatureLinks.mjs');
const schema = await import('../src/lib/magazine/magazineSchema.mjs');
const stories = await import('../src/lib/magazine/playerStories.mjs');
const storyServer = await import('../src/lib/magazine/playerStoryServer.mjs');

function fakeClient(tables = {}, { errors = {} } = {}) {
    const writes = [];
    return {
        writes,
        from(table) {
            const q = { filters: [], ins: [], op: 'select', payload: null };
            const result = () => {
                if (errors[table]) return { data: null, error: { message: errors[table] } };
                if (q.op === 'insert') return { data: [{ id: 'new-issue-id', ...q.payload }], error: null };
                const rows = (tables[table] || []).filter(
                    (r) =>
                        q.filters.every(([k, v]) => String(r[k]) === String(v)) &&
                        q.ins.every(([k, vs]) => vs.map(String).includes(String(r[k])))
                );
                if (q.op === 'update') return { data: rows.map((r) => ({ ...r, ...q.payload })), error: null };
                return { data: rows, error: null };
            };
            const chain = {
                select: () => chain,
                eq: (k, v) => {
                    q.filters.push([k, v]);
                    return chain;
                },
                in: (k, vs) => {
                    q.ins.push([k, vs]);
                    return chain;
                },
                gte: () => chain,
                lt: () => chain,
                gt: () => chain,
                is: () => chain,
                order: () => chain,
                range: async () => result(),
                limit: async () => result(),
                then: (res, rej) => Promise.resolve(result()).then(res, rej),
                insert: (payload) => {
                    q.op = 'insert';
                    q.payload = payload;
                    writes.push({ table, op: 'insert', payload });
                    return chain;
                },
                update: (payload) => {
                    q.op = 'update';
                    q.payload = payload;
                    writes.push({ table, op: 'update', payload });
                    return chain;
                },
            };
            return chain;
        },
    };
}

function releaseNoteRow(id, path, area) {
    return {
        id: `vault-${id}`,
        issue_period: PERIOD,
        section: 'platform_highlight',
        source_type: 'release_note',
        source_id: id,
        headline: `Law Check ${id}`,
        deck: 'A feature that shipped this month for the feature links law.',
        body_text: 'w',
        editorial_score: 88,
        is_excluded: false,
        metadata_json: { kind: 'release_note', area, path, shippedOn: '2026-12-31', prs: [{ repo: 'smarter-poker-world-hub', number: 900000 + id.length }] },
    };
}

const championFacts = { screenName: 'RiverRat', cashes: 4, wins: 1, bestFinish: 1, prizeChips: 2100 };
const consentRow = (status, extra = {}) => ({
    id: `c-${status}`,
    issue_period: PERIOD,
    story_kind: 'club_champion',
    user_id: HUMAN_A,
    status,
    story_facts: championFacts,
    answered_at: '2026-12-20T00:00:00Z',
    ...extra,
});
const grantedChampion = () => stories.selectPrintablePlayerStories([consentRow('granted')], PERIOD)[0];
const grantedHand = (token = 'TSbeXaMy') =>
    stories.selectPrintablePlayerStories(
        [
            consentRow('granted', {
                id: 'c-hand',
                story_kind: 'hand_of_month',
                story_facts: { screenName: 'RiverRat', token, variant: 'NLH', stakes: '1/2', potLabel: '4,200', potChips: 4200, potBigBlinds: 2100 },
            }),
        ],
        PERIOD
    )[0];

// ═══ PART A: links into features ═════════════════════════════════════════════

test('FL A1: an entry points at a player page on smarter.poker, or at nothing', () => {
    const p = links.magazineFeatureItemPath;
    assert.equal(p({ path: '/hub/trivia/tournaments' }), '/hub/trivia/tournaments');
    assert.equal(p({ url: 'https://smarter.poker/hub/club-arena/?join=25450&utm_source=mag_qr&utm_medium=qr' }), '/hub/club-arena/?join=25450', 'print tags removed, real query kept');
    assert.equal(p({ url: 'https://www.smarter.poker/hub/training' }), '/hub/training');
    for (const outside of ['https://example.com/hub', 'http://smarter.poker/hub', '//evil.example/hub', 'javascript:alert(1)', 'https://smarter.poker.evil.com/hub', '', null]) {
        assert.equal(p({ url: outside }), '', `outside or unsafe: ${outside}`);
    }
    for (const staff of ['/admin', '/hub/admin/magazine', '/horses', '/api/news/magazine', '/hub/godmode', '/auth/login']) {
        assert.equal(p({ path: staff }), '', `staff page: ${staff}`);
    }
});

test('FL A2: only a player page that is not the magazine prints an entry QR, and only with print attribution', () => {
    const qr = (path, qrUrl) => links.magazineFeatureItemQrUrl({ path, qrUrl });
    const tagged = 'https://smarter.poker/hub/trivia/tournaments?utm_source=mag_qr&utm_medium=qr&utm_campaign=mag_2026-12&utm_content=p41_new_on_smarter_poker';
    assert.equal(qr('/hub/trivia/tournaments', tagged), tagged);
    assert.equal(qr('/hub/trivia/tournaments', 'https://smarter.poker/hub/trivia/tournaments'), '', 'a QR without print attribution is not printed');
    assert.equal(qr('/hub/trivia/tournaments', tagged.replace('/tournaments', '')), '', 'a QR to another page is not printed');
    assert.equal(qr('/hub/trivia/tournaments', tagged.replace('smarter.poker', 'example.com')), '', 'a QR to another host is not printed');
    for (const self of ['/hub/magazine', '/hub/magazine/live', '/hub/magazine/2026-12']) {
        assert.equal(qr(self, `https://smarter.poker${self}?utm_source=mag_qr`), '', `never a QR back to the magazine: ${self}`);
    }
    assert.equal(links.magazineFeatureItemQrUrl({ url: 'https://example.com/x', qrUrl: 'https://example.com/x?utm_source=mag_qr' }), '');
    assert.equal(links.magazineFeatureItemQrUrl({ path: '/hub/admin', qrUrl: 'https://smarter.poker/hub/admin?utm_source=mag_qr' }), '');
    assert.ok(links.MAGAZINE_ITEM_QR_IN >= links.MAGAZINE_ITEM_QR_MIN_IN && links.MAGAZINE_ITEM_QR_MIN_IN >= 0.6, 'an entry QR prints at 0.6 in or larger');
});

test('FL A3: the web button links with magazine_web attribution and never mag_qr', () => {
    const item = {
        path: '/hub/trivia/tournaments',
        url: 'https://smarter.poker/hub/trivia/tournaments?utm_source=mag_qr&utm_medium=qr',
        qrUrl: 'https://smarter.poker/hub/trivia/tournaments?utm_source=mag_qr',
        releaseId: 'trivia-matinee',
        title: 'Trivia Matinee',
        category: 'Trivia',
    };
    const href = links.magazineFeatureItemWebHref(item, { period: PERIOD });
    const u = new URL(href, 'https://smarter.poker');
    assert.equal(u.pathname, '/hub/trivia/tournaments');
    assert.equal(u.searchParams.get('utm_source'), 'magazine_web');
    assert.equal(u.searchParams.get('utm_medium'), 'issue_edition');
    assert.equal(u.searchParams.get('utm_campaign'), 'mag_2026-12');
    assert.equal(u.searchParams.get('utm_content'), 'trivia-matinee');
    assert.doesNotMatch(href, /mag_qr|utm_medium=qr\b/);
    assert.equal(links.magazineFeatureItemWebHref({ url: 'https://example.com/x' }, { period: PERIOD }), '', 'no button to an outside site');
    // Short, Title Case words.
    assert.equal(links.magazineFeatureItemCtaLabel(item), 'Open Trivia Matinee');
    assert.equal(links.magazineFeatureItemCtaLabel({ title: 'A Much Longer Feature Name That Runs On', category: 'Club Arena' }), 'Open Club Arena');
    assert.equal(links.magazineFeatureItemCtaLabel({ title: 'Ask: What Is New Here?' }), 'Try It Now');
    for (const label of ['Open Trivia Matinee', 'Open Club Arena', links.MAGAZINE_FEATURE_FALLBACK_LABEL]) {
        assert.ok(label.split(' ').every((w) => /^[A-Z0-9]/.test(w)), `${label} is Title Case`);
    }
});

test('FL A4: a compiled New On entry prints a QR only when it may, and its web links stay clean', async () => {
    const { buildMagazineManifestFromVault } = await import('../src/lib/magazine/magazineCompiler.mjs');
    const m = buildMagazineManifestFromVault({
        issueNumber: 2,
        volumeNumber: 1,
        issuePeriod: PERIOD,
        vaultItems: [releaseNoteRow('fl-law-self', '/hub/magazine/live', 'Magazine'), releaseNoteRow('fl-law-trivia', '/hub/trivia/tournaments', 'Trivia')],
        overrides: { siteUrl: 'https://smarter.poker', nowMs: Date.parse('2026-12-31T13:00:00Z') },
    });
    const newOn = m.pages.filter((p) => p.kind === 'new_on_smarter_poker');
    assert.equal(newOn.length, 2);
    const entries = newOn.flatMap((p) => p.items.map((it) => ({ it, page: p })));
    const self = entries.find(({ it }) => it.releaseId === 'fl-law-self');
    const trivia = entries.find(({ it }) => it.releaseId === 'fl-law-trivia');
    assert.ok(self && trivia, 'both law entries are on the New On pages');
    assert.equal(links.magazineFeatureItemQrUrl(self.it), '', 'an entry about the magazine itself prints no QR');
    assert.match(trivia.it.qrUrl, /^https:\/\/smarter\.poker\/hub\/trivia\/tournaments\?utm_source=mag_qr&utm_medium=qr&utm_campaign=mag_2026-12&utm_content=p4[01]_new_on_smarter_poker$/);
    assert.equal(links.magazineFeatureItemQrUrl(trivia.it), trivia.it.qrUrl);
    for (const { it, page } of entries) {
        const q = links.magazineFeatureItemQrUrl(it);
        if (q) assert.ok(!schema.isSelfReferentialMagazineQr(q), `p${page.pageNumber}: no QR back to the magazine`);
        assert.doesNotMatch(String(it.url || ''), /mag_qr/, `p${page.pageNumber}: an entry's web link never carries the print source`);
        assert.doesNotMatch(String(page.ctaUrl || ''), /mag_qr/, `p${page.pageNumber}: ctaUrl stays clean (MAG LAW 23)`);
    }
    assert.equal(m.pages.length, 48, 'the 48-page plan is unchanged');
});

test('FL A5: the web edition shows a #SmarterDesign button; print shows the entry QR and its short address', () => {
    const src = read('src/components/magazine/MagazineSpreadRenderer.js');
    const layout = src.slice(src.indexOf('function NewOnSmarterPokerLayout'), src.indexOf('function DirectoryGridLayout'));
    assert.match(layout, /magazineFeatureItemWebHref\(it, \{ period \}\)/, 'the button links through the web helper');
    assert.match(layout, /magazineFeatureItemQrUrl\(it\)/, 'the QR comes from the gated print helper');
    const button = src.slice(src.indexOf('function FeatureButton'), src.indexOf('function FeatureQr'));
    assert.match(button, /className="sd-button sd-primary spm-feature-cta"/, '#SmarterDesign cobalt primary button');
    assert.match(button, /medium: MAGAZINE_WEB_MEDIUMS\.issueEdition/);
    assert.match(button, /sendMagazineEvent\(\s*MAGAZINE_FEATURE_CLICK_EVENT,\s*magazineFeatureClickProperties\(/);
    const qr = src.slice(src.indexOf('function FeatureQr'), src.indexOf('function Briefs'));
    assert.match(qr, /buildMagazineQrDataUri\(link\.qrUrl, 240\)/);
    const briefs = src.slice(src.indexOf('function Briefs'), src.indexOf('/* Page layouts'));
    assert.match(briefs, /const printQr = isPrint\(mode\) && link\?\.qrUrl \? link : null;/, 'the entry QR prints only in print');
    assert.match(briefs, /const webCta = !isPrint\(mode\) && link\?\.href \? link : null;/, 'the button shows only on the web');
    assert.match(briefs, /formatReadableShortPath\(printQr\.qrUrl\)/, 'the short address prints under the entry');
    assert.doesNotMatch(src, /mag_qr/, 'the renderer never writes the print source itself');
    // 0.6 in of an 8.375 in sheet is 7.17cqw: the printed QR is at least that.
    const css = read('src/components/magazine/magazine-print.css');
    const rule = css.match(/\.spm-brief__qr \{([^}]*)\}/);
    assert.ok(rule, 'entry QR style exists');
    const w = Number((rule[1].match(/width:\s*([\d.]+)cqw/) || [])[1]);
    const h = Number((rule[1].match(/height:\s*([\d.]+)cqw/) || [])[1]);
    assert.ok(w >= (0.6 / 8.375) * 100 && h >= (0.6 / 8.375) * 100, `entry QR is at least 0.6 in (${w}cqw)`);
    assert.doesNotMatch(rule[1], /data-spm-optional/);
    // The button keeps to the page: it scales with the sheet, not the window.
    const cta = css.match(/\.spm-sheet \.spm-feature-cta \{([^}]*)\}/);
    assert.ok(cta && /min-height:\s*[\d.]+cqw/.test(cta[1]) && /font-size:[^;]*cqw/.test(cta[1]));
});

test('FL A6: the PDF prints each New On entry QR (at least 0.6 in) from the gated helper', () => {
    const src = read('src/lib/magazine/magazinePdfBuilder.mjs');
    const items = src.slice(src.indexOf('function renderItemsOrFeaturePdfPage'), src.indexOf('function buildSynthesizedPagesWhenEmpty'));
    assert.match(items, /const itemQr = featureLinks \? magazineFeatureItemQrUrl\(item\) : '';/);
    assert.match(items, /drawVectorQrSquare\(doc, itemQr, [^;]*MAGAZINE_ITEM_QR_IN, y \+ 0\.2, MAGAZINE_ITEM_QR_IN\)/);
    assert.match(items, /formatShortPdfPath\(itemQr\)/, 'the short address prints under the entry');
    assert.match(src, /const featureLinks = isMagazineFeatureLinkKind\(kind\);/);
    assert.deepEqual([...links.MAGAZINE_FEATURE_LINK_KINDS], ['new_on_smarter_poker']);
});

// ═══ PART B: player stories with permission ══════════════════════════════════

test('FL B1: the manifest keeps only granted player stories, in a strict shape', () => {
    const champ = grantedChampion();
    const hand = grantedHand();
    assert.equal(champ.consentStatus, 'granted');
    const m = schema.normalizeIssueManifest({
        issuePeriod: PERIOD,
        playerStories: [
            { ...champ, userId: HUMAN_A, facts: { secret: 1 }, extra: '<script>' },
            { ...champ, consentId: 'dupe-kind' },
            hand,
            { ...champ, kind: 'club_champion', consentStatus: 'requested' },
            { ...champ, kind: 'poy_player' },
            { ...hand, replayPath: 'https://evil.example/h/x' },
        ],
    });
    assert.deepEqual(m.playerStories.map((s) => s.kind), ['club_champion', 'hand_of_month']);
    assert.deepEqual(Object.keys(m.playerStories[0]).sort(), ['body', 'consentId', 'consentStatus', 'headline', 'kind', 'label', 'screenName'].sort());
    assert.equal(m.playerStories[0].consentId, champ.consentId, 'the first granted story of a kind wins');
    assert.equal(m.playerStories[1].replayPath, '/h/TSbeXaMy');
    for (const status of ['requested', 'declined', 'withdrawn', 'GRANTED', '', undefined]) {
        assert.deepEqual(schema.normalizeIssueManifest({ playerStories: [{ ...champ, consentStatus: status }] }).playerStories, [], `${status} never reaches a manifest`);
    }
    assert.deepEqual(schema.normalizeIssueManifest({ playerStories: [{ ...champ, consentId: '' }] }).playerStories, [], 'no consent row, no story');
    assert.deepEqual(schema.normalizeIssueManifest({}).playerStories, [], 'an issue without stories has none');
    assert.equal(stories.PLAYER_STORY_KINDS, schema.MAGAZINE_PLAYER_STORY_KINDS, 'one list of kinds');
});

test('FL B2: attach drops anything not granted', () => {
    const champ = grantedChampion();
    for (const s of [
        { ...champ, consentStatus: undefined },
        { ...champ, consentStatus: 'requested' },
        { ...champ, consentStatus: 'withdrawn' },
        { ...champ, consentId: undefined },
        { kind: 'club_champion', headline: 'Club Champion: X', body: ['X cashed.'], screenName: 'X', consentId: 'c1' },
    ]) {
        const out = stories.attachPlayerStoriesToManifest({ meta: {} }, [s]);
        assert.deepEqual(out.playerStories, []);
        assert.equal(out.meta.playerStoryCount, 0);
    }
    const kept = stories.attachPlayerStoriesToManifest({ meta: {} }, [champ]);
    assert.equal(kept.playerStories.length, 1);
    assert.deepEqual(kept.playerStories[0].body, champ.body, 'the exact sentences the player agreed to');
});

test('FL B3: each story has one place, and a page without one renders as before', () => {
    const champ = grantedChampion();
    const hand = grantedHand('TSbeXaMy');
    const list = [champ, hand];
    const kings24 = { kind: 'kings_club_champions', pageNumber: 24, runIndex: 0 };
    const kings25 = { kind: 'kings_club_champions', pageNumber: 25, runIndex: 1, spot: { kind: 'hand_of_month', token: 'TSbeXaMy' } };
    assert.deepEqual(schema.magazinePlayerStoriesForPage(kings24, list).map((s) => s.kind), ['club_champion']);
    assert.deepEqual(schema.magazinePlayerStoriesForPage(kings25, list).map((s) => s.kind), ['hand_of_month']);
    assert.deepEqual(schema.magazinePlayerStoriesForPage({ ...kings25, spot: { kind: 'hand_of_month', token: 'OtherHnd' } }, list), [], 'a story about another hand never prints');
    for (const kind of ['hand_of_the_month', 'poy_standings', 'new_on_smarter_poker', 'feature_spotlight']) {
        assert.deepEqual(schema.magazinePlayerStoriesForPage({ kind, pageNumber: 38, runIndex: 0 }, list), [], `${kind} prints no player story`);
    }
    assert.deepEqual(schema.magazinePlayerStoriesForPage(kings24, []), []);
    assert.deepEqual(schema.magazinePlayerStoriesForPage(kings24, undefined), []);
    assert.deepEqual(schema.magazinePlayerStoriesForPage(kings24, [{ ...champ, consentStatus: 'declined' }]), [], 'the page re-checks the manifest shape');
});

test('FL B4: the compile attaches granted stories only, and a failed read leaves them out', async () => {
    const { compileMonthlyMagazineIssue } = await import('../src/lib/magazine/magazineCompiler.mjs');
    const run = async (tables, opts) => {
        const client = fakeClient({ magazine_vault_items: [], magazine_issues: [], ...tables }, opts);
        const out = await compileMonthlyMagazineIssue(client, { issuePeriod: PERIOD, nowMs: Date.parse('2026-12-31T13:00:00Z') });
        const saved = client.writes.find((w) => w.table === 'magazine_issues' && (w.op === 'insert' || w.op === 'update'));
        return { out, saved };
    };
    const granted = await run({ magazine_story_consents: [consentRow('granted'), consentRow('declined', { id: 'c-d', story_kind: 'hand_of_month' })] });
    assert.deepEqual(granted.out.manifest.playerStories.map((s) => s.kind), ['club_champion']);
    assert.equal(granted.out.manifest.meta.playerStoryCount, 1);
    assert.deepEqual(granted.saved.payload.manifest_json.playerStories.map((s) => s.headline), ['Club Champion: RiverRat'], 'the saved issue carries the story');
    assert.equal(granted.out.manifest.pages.length, 48);

    const none = await run({ magazine_story_consents: [consentRow('requested'), consentRow('withdrawn', { id: 'c-w' })] });
    assert.deepEqual(none.out.manifest.playerStories, []);
    assert.doesNotMatch(JSON.stringify(none.saved.payload), /RiverRat/, 'nobody is named without permission');

    const failed = await run({}, { errors: { magazine_story_consents: 'boom' } });
    assert.deepEqual(failed.out.manifest.playerStories, []);
    // The plan never changes: same pages, numbers and kinds with or without a story.
    const plan = (m) => m.pages.map((p) => `${p.pageNumber}:${p.kind}`).join(',');
    assert.equal(plan(granted.out.manifest), plan(none.out.manifest));

    const src = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(src, /const printableStories = await loadPrintablePlayerStories\(client, period\);/);
    assert.match(src, /const unsponsoredManifest = attachPlayerStoriesToManifest\(buildMagazineManifestFromVault\(\{[\s\S]*?\}\), printableStories\);\s*\/\/[^\n]*\n\s*const builtManifest = withSponsorPlacements\(unsponsoredManifest,/);
    assert.match(src, /runMagazineQualityGate\(builtManifest, \{/, 'the gate checks the issue with its stories');
});

test('FL B5: a story withdrawn after the compile is taken out of every server read', async () => {
    const champ = grantedChampion();
    const manifest = schema.normalizeIssueManifest({ issuePeriod: PERIOD, playerStories: [champ], meta: { a: 1 } });
    const keep = storyServer.keepStillGrantedPlayerStories;
    const still = await keep(fakeClient({ magazine_story_consents: [consentRow('granted')] }), manifest);
    assert.equal(still, manifest, 'a story still granted keeps the same manifest');
    for (const rows of [[consentRow('withdrawn', { id: champ.consentId })], [consentRow('granted', { issue_period: '2026-11' })], [consentRow('granted', { story_kind: 'hand_of_month' })], []]) {
        const out = await keep(fakeClient({ magazine_story_consents: rows }), manifest);
        assert.deepEqual(out.playerStories, []);
        assert.equal(out.meta.playerStoryCount, 0);
        assert.equal(out.meta.a, 1);
    }
    const failed = await keep(fakeClient({}, { errors: { magazine_story_consents: 'boom' } }), manifest);
    assert.deepEqual(failed.playerStories, [], 'a failed read prints no story');
    assert.deepEqual((await keep(null, manifest)).playerStories, []);
    const empty = schema.normalizeIssueManifest({ issuePeriod: PERIOD });
    assert.equal(await keep(null, empty), empty, 'no story, no read');

    const issue = read('pages/hub/magazine/[issue].js');
    const print = read('pages/hub/magazine/print/[issue].js');
    const api = read('pages/api/news/magazine.js');
    const pdf = read('pages/api/news/magazine-pdf.js');
    assert.match(issue, /await keepStillGrantedPlayerStories\(sb, normalizeIssueManifest\(chosen\.manifest_json/);
    assert.match(print, /await keepStillGrantedPlayerStories\(sb, normalizeIssueManifest\(chosen\.manifest_json/);
    assert.match(api, /manifest = await keepStillGrantedPlayerStories\(sb, manifest\);/, 'the publish step');
    assert.match(api, /await keepStillGrantedPlayerStories\(sb, normalizeIssueManifest\(row\.manifest_json/, 'the issue read');
    assert.match(pdf, /const manifest = await keepStillGrantedPlayerStories\(sb, storedManifest\);/);
    assert.match(pdf, /hasValidCachedPdf && !playerStoryWithdrawn/, 'a cached PDF with a withdrawn story is never served');
});

test('FL B6: the page and the PDF print player stories only from the manifest', () => {
    const src = read('src/components/magazine/MagazineSpreadRenderer.js');
    assert.equal((src.match(/playerStories/g) || []).length, 1, 'one read of the stories in the renderer');
    assert.match(src, /const stories = magazinePlayerStoriesForPage\(page, issueMeta\?\.playerStories\);/);
    assert.equal((src.match(/<PlayerStoryBox /g) || []).length, 2);
    assert.match(src, /\{championStory \? <PlayerStoryBox story=\{championStory\} \/> : null\}/);
    assert.match(src, /\{handStory \? <PlayerStoryBox story=\{handStory\} \/> : null\}/);
    const box = src.slice(src.indexOf('function PlayerStoryBox'), src.indexOf('function PlayingCards'));
    assert.doesNotMatch(box, /userId|facts|consentId|horse|simulat/i, 'the box prints the agreed words and nothing else');
    const hypo = src.slice(src.indexOf('function HandOfTheMonthLayout'), src.indexOf('function NewOnSmarterPokerLayout'));
    assert.doesNotMatch(hypo, /PlayerStoryBox|playerStor/, 'the hypothetical hand pages name no real player');

    const pdf = read('src/lib/magazine/magazinePdfBuilder.mjs');
    assert.equal((pdf.match(/playerStories/g) || []).length, 1, 'one read of the stories in the PDF');
    assert.match(pdf, /for \(const story of magazinePlayerStoriesForPage\(page, issueMeta\?\.playerStories\)\)/);
    const hypoPdf = pdf.slice(pdf.indexOf('function renderHandOfTheMonthPdfPage'), pdf.indexOf('export function lastWholeSentencesThatFit'));
    assert.doesNotMatch(hypoPdf, /PlayerStory|playerStor/);
});

test('FL B7: the CI step runs these laws', () => {
    const wf = read('.github/workflows/build-safety-gate.yml');
    const step = wf.slice(wf.indexOf('- name: Magazine Autopilot Laws'));
    assert.match(step.split('\n')[1], /__tests__\/magazine-feature-links\.law\.test\.mjs/);
});

// ═══ PDF (needs jspdf: runs in CI) ═══════════════════════════════════════════

function pdfText(buf) {
    const raw = Buffer.from(buf).toString('latin1');
    let text = raw;
    for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
        try {
            text += inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
        } catch {
            /* not a deflated stream */
        }
    }
    return text;
}

test('FL PDF: entry QR addresses and granted stories print; nothing else does', async (t) => {
    const hasJspdf = await import('jspdf').then(() => true, () => false);
    if (!hasJspdf) {
        t.skip('jspdf is not installed here; CI runs this case');
        return;
    }
    const { buildMagazineIssuePdfBuffer } = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    const champ = grantedChampion();
    const base = {
        issuePeriod: PERIOD,
        pages: [
            { pageNumber: 1, kind: 'front_cover', headline: 'Cover' },
            { pageNumber: 2, kind: 'kings_club_champions', headline: 'Kings Club Results', standings: [], items: [] },
            {
                pageNumber: 3,
                kind: 'new_on_smarter_poker',
                headline: 'New On Smarter.Poker',
                qrUrl: 'https://smarter.poker/hub',
                items: [
                    {
                        title: 'Trivia Matinee',
                        headline: 'Trivia Matinee',
                        summary: 'A daily trivia tournament.',
                        path: '/hub/trivia/tournaments',
                        url: 'https://smarter.poker/hub/trivia/tournaments',
                        qrUrl: 'https://smarter.poker/hub/trivia/tournaments?utm_source=mag_qr&utm_medium=qr&utm_campaign=mag_2026-12&utm_content=p03_new_on_smarter_poker',
                    },
                    {
                        title: 'Outside Thing',
                        headline: 'Outside Thing',
                        summary: 'Lives on another site.',
                        url: 'https://example.com/outside-thing',
                        qrUrl: 'https://example.com/outside-thing?utm_source=mag_qr',
                    },
                ],
            },
            { pageNumber: 4, kind: 'back_cover', headline: 'Back' },
        ],
    };
    const withStory = pdfText(await buildMagazineIssuePdfBuffer({ ...base, playerStories: [champ] }, { embedImages: false }));
    assert.match(withStory, /smarter\.poker\/hub\/trivia\/tournaments/, 'the entry prints its short address');
    assert.doesNotMatch(withStory, /example\.com\/outside-thing/, 'an outside entry prints no QR address');
    assert.match(withStory, /Club Champion: RiverRat/, 'a granted story prints');
    const withoutStory = pdfText(
        await buildMagazineIssuePdfBuffer({ ...base, playerStories: [{ ...champ, consentStatus: 'requested' }] }, { embedImages: false })
    );
    assert.doesNotMatch(withoutStory, /RiverRat/, 'a story without permission never prints');
});

// FL C1 (2026-12-22): the preview build of the merged magazine branch failed
// because the browser renderer imported the feature wire for one regex, and the
// wire reaches the vault harvester (node:crypto, node:dns, sharp). Local laws
// never bundle for the browser, so this law walks every magazine component's
// import graph, dynamic imports included, and refuses any server-only module.
test('FL C1: no magazine component reaches a server-only module through its imports', () => {
    const SERVER_ONLY = /^node:|^(fs|dns|net|tls|crypto|child_process|worker_threads)(\/|$)|^@supabase\/supabase-js$|^jspdf$|^sharp$|^resend$/;
    const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)|\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;
    const resolveRel = (from, spec) => {
        const base = path.resolve(path.dirname(from), spec);
        for (const c of [base, `${base}.js`, `${base}.mjs`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.js')]) {
            if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
        }
        return null;
    };
    const seen = new Set();
    const hits = [];
    const walk = (file, chain) => {
        if (seen.has(file)) return;
        seen.add(file);
        for (const m of fs.readFileSync(file, 'utf8').matchAll(IMPORT_RE)) {
            const spec = m[1] || m[2] || m[3] || m[4];
            if (spec.startsWith('.')) {
                const r = resolveRel(file, spec);
                if (r) walk(r, [...chain, path.relative(ROOT, r)]);
            } else if (SERVER_ONLY.test(spec)) {
                hits.push(`${spec} <= ${chain.join(' -> ')}`);
            }
        }
    };
    const dir = path.join(ROOT, 'src/components/magazine');
    const entries = fs
        .readdirSync(dir)
        .filter((f) => /\.(jsx?|mjs)$/.test(f))
        .map((f) => path.join(dir, f))
        .concat(path.join(ROOT, 'src/components/admin/MagazineOutreachPanel.jsx'));
    for (const e of entries) walk(e, [path.relative(ROOT, e)]);
    assert.ok(seen.size > entries.length, 'the walk followed the components into their imports');
    assert.deepEqual(hits, [], 'a magazine component imports a server-only module');
});
