/**
 * Magazine print laws (Dan, 2026-12-22).
 *
 *   PRINT 1  Every page photo carries its print rights from the vault: ours
 *            (a Smarter.Poker source), licensed (recorded on the vault row) or
 *            someone else's. The manifest keeps them.
 *   PRINT 2  The press edition prints a photo only when it is cleared AND sharp
 *            at 300 dpi in its box; anything else becomes our own vector art,
 *            with no outlet credit or caption, and the preflight says why.
 *   PRINT 3  The press edition's vector colour is CMYK.
 *   PRINT 4  The press edition embeds every font it draws with (Liberation,
 *            OFL, metric-compatible with Helvetica, Times and Courier); a
 *            missing font file stops the press build; the reader PDF keeps
 *            jsPDF's standard fonts.
 *
 * Why it broke: the vault kept no rights at all, so an outlet's photo and our
 * own art looked the same to the printer; the press PDF printed whatever web
 * photo it had (masters stop at 2400 px, about 286 dpi across a full page and
 * inside pages used 1200 px crops); and every colour went out as RGB.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const JPEG_32x18 = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAASACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK6j5YKKKKACiiigAooooA/9k=', 'base64');
const STORE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11';

/** The same tiny JPEG with its frame header saying 3600 x 2400: "sharp" to the size check. */
function bigJpeg() {
    const b = Buffer.from(JPEG_32x18);
    for (let i = 0; i < b.length - 9; i += 1) {
        if (b[i] === 0xff && b[i + 1] === 0xc0) {
            b.writeUInt16BE(2400, i + 5);
            b.writeUInt16BE(3600, i + 7);
            break;
        }
    }
    return b;
}

test('PRINT 1: print rights come from the vault and survive the manifest', async () => {
    const A = await import('../src/lib/magazine/magazineArtDirection.mjs');
    assert.equal(A.vaultPhotoRights({ source_type: 'poker_news' }), 'third_party');
    assert.equal(A.vaultPhotoRights({ source_type: 'live_event' }), 'third_party');
    assert.equal(A.vaultPhotoRights({ source_type: 'video_library' }), 'third_party', 'a video frame belongs to its maker');
    assert.equal(A.vaultPhotoRights({ source_type: 'kings_club_tournament' }), 'owned');
    assert.equal(A.vaultPhotoRights({ source_type: 'poker_news', metadata_json: { rights: 'licensed' } }), 'licensed');
    assert.equal(A.vaultPhotoRights({ source_type: 'poker_news', metadata_json: { rights: 'free' } }), 'third_party', 'only owned or licensed clear a photo');
    const S = await import('../src/lib/magazine/magazineSchema.mjs');
    const kept = S.normalizeIssueManifest({ pages: [{ pageNumber: 1, kind: 'front_cover', imageRole: 'photo', imageUrl: `${STORE}/a.jpg`, imageRights: 'licensed' }] });
    assert.equal(kept.pages[0].imageRights, 'licensed', 'the manifest keeps the rights');
    const dropped = S.normalizeIssueManifest({ pages: [{ pageNumber: 1, kind: 'front_cover', imageRights: 'mine' }] });
    assert.equal(dropped.pages[0].imageRights, '');
    const art = read('src/lib/magazine/magazineArtDirection.mjs');
    assert.match(art, /p\.imageRights = pick\.role === 'photo' \? ledger\.get\(magazineImageAssetKey\(pick\.url\)\)\?\.rights \|\| 'third_party' : '';/, 'unknown is someone else\u2019s');
});

test('PRINT 2 and 3: the press edition prints cleared, sharp photos only, in CMYK vector colour', async (t) => {
    const P = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    assert.equal(P.PRESS_MIN_DPI, 300);
    assert.equal(Math.round(P.effectivePhotoDpi({ width: 2400, height: 1600 }, 8.625, 5.375)), 278, 'a 2400 px master is not sharp across the cover');
    assert.ok(P.effectivePhotoDpi({ width: 3600, height: 2400 }, 8.625, 5.375) >= 300);
    assert.deepEqual(P.rgbToCmyk(0, 0, 0), [0, 0, 0, 1]);
    assert.deepEqual(P.rgbToCmyk(255, 255, 255), [0, 0, 0, 0]);
    assert.deepEqual(P.rgbToCmyk(9, 24, 40), [0.775, 0.4, 0, 0.843]);
    assert.equal(P.pressPhotoCleared({ imageRights: 'owned' }), true);
    assert.equal(P.pressPhotoCleared({ imageRights: 'third_party' }), false);
    assert.equal(P.pressPhotoCleared({}), false);
    const s = P.summarizePressReport([
        { page: 1, decision: 'house_art', reason: 'rights' },
        { page: 6, decision: 'house_art', reason: 'resolution', dpi: 120 },
        { page: 7, decision: 'photo', dpi: 310 },
    ]);
    assert.deepEqual([s.photos, s.houseArt, s.heldForRights, s.heldForResolution, s.vectorColor], [1, 2, 1, 1, 'cmyk']);

    const src = read('src/lib/magazine/magazinePdfBuilder.mjs');
    assert.match(src, /function drawPhotoCover\(doc, img, x, y, w, h\) \{\n    if \(doc\.__smarterPress\) \[x, y, w, h\] = extendBoxToBleed\(x, y, w, h\);\n    if \(doc\.__smarterPress\) \{/, 'the press check sits in the one function every photo goes through');
    assert.match(src, /if \(drawn === 'art'\) return below \+ 0\.08;/, 'house art carries no outlet credit or caption');
    assert.match(src, /const pressCover = coverPhoto && pressPhotoCleared\(page\) \? coverPhoto : PRESS_HOUSE_ART;/);
    assert.match(src, /press && photo && !pressPhotoCleared\(page\) \? PRESS_HOUSE_ART : photo/);
    const route = read('pages/api/news/magazine-pdf.js');
    assert.match(route, /res\.setHeader\('X-Press-Preflight'/);

    const hasJspdf = await import('jspdf').then(() => true, () => false);
    if (!hasJspdf) {
        t.skip('jspdf is not installed here; CI builds the press file');
        return;
    }
    const big = bigJpeg();
    const fetchImpl = async (url) => {
        const body = /sharp/.test(url) ? big : JPEG_32x18;
        return { ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
    };
    const pages = Array.from({ length: 8 }, (_, i) => ({
        pageNumber: i + 1,
        kind: i === 0 ? 'front_cover' : i === 7 ? 'back_cover' : 'cover_feature',
        headline: `Page ${i + 1}`,
        paragraphs: ['A short paragraph about the event.'],
        imageRole: i === 0 || i === 7 ? undefined : 'photo',
        imageCredit: 'PokerNews',
        imageRights: i === 1 ? 'third_party' : 'owned',
        imageUrl: i === 0 ? `${STORE}/cover-web.jpg` : i === 2 ? `${STORE}/p2-sharp.jpg` : `${STORE}/p${i}-web.jpg`,
    }));
    const buf = await P.buildMagazineIssuePdfBuffer({ slug: '2026-11', title: 'Test', pageCount: 8, pages }, { embedImages: true, fetchImpl, press: true });
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    const r = buf.pressReport;
    const byPage = new Map(r.pages.map((e) => [e.page, e]));
    assert.equal(byPage.get(2).reason, 'rights', 'someone else\u2019s photo never goes to the printer');
    assert.equal(byPage.get(3).decision, 'photo', 'an owned, sharp photo prints');
    assert.equal(byPage.get(4).reason, 'resolution', 'an owned but soft photo becomes our art');
    assert.equal(byPage.get(1).decision, 'house_art', 'the cover is never an empty box');
    assert.equal(r.vectorColor, 'cmyk');
    const reader = await P.buildMagazineIssuePdfBuffer({ slug: '2026-11', title: 'Test', pageCount: 8, pages }, { embedImages: true, fetchImpl });
    assert.equal(reader.pressReport, undefined, 'the reader PDF is unchanged');
});

// OWN 1-3 (Dan, 2026-12-22: "print needs permission or our own art and
// writing"). Why it broke: the compiler printed outlets' summaries on the news
// rail and their scraped article text, nearly word for word, as the cover
// story and secondary feature, and nothing checked a page for copied words.
const outletStory = {
    id: 'v1',
    issue_period: '2026-12',
    section: 'cover_candidate',
    source_type: 'poker_news',
    author_byline: 'PokerNews',
    headline: 'Chenxiang Miao Wins a Flip for WPT World Championship Title',
    deck: 'Chenxiang Miao secured the WPT World Championship title at Wynn Las Vegas, earning a record payday after prevailing in a final hand against Jesse McVicker.',
    body_text:
        'Chenxiang Miao secured the WPT World Championship title at Wynn Las Vegas after a marathon final table that lasted more than ten hours.\n\nThe final hand was a coin flip between pocket nines and ace king that held for Miao when the board ran out clean.',
    metadata_json: { byline: 'PokerNews' },
};
const retelling = {
    headline: 'Miao Takes The WPT World Championship On A Coin Flip',
    deck: 'A ten hour final table in Las Vegas ended when Chenxiang Miao held his nines against ace king, giving him the biggest title of his career.',
    body: Array.from({ length: 4 }, (_, i) => `Paragraph ${'ABCD'[i]}: the last day at the Wynn turned into a long grind as stacks shifted again and again before the title was settled on one all in hand where the pair held up for Miao.`).join('\n\n'),
};

test('OWN 1: an outlet story prints our retelling, or its facts without the outlet\u2019s sentences', async () => {
    const O = await import('../src/lib/magazine/ownWords.mjs');
    const pending = O.printableVaultItems([outletStory])[0];
    assert.equal(pending.body_text, '', 'no retelling yet: none of the outlet\u2019s article text');
    assert.equal(pending.deck, '');
    assert.equal(pending.ourWords, false);
    const ours = O.validateOurWords(outletStory, retelling);
    assert.ok(ours, 'a real retelling passes');
    const done = O.printableVaultItems([{ ...outletStory, metadata_json: { byline: 'PokerNews', ourWords: ours } }])[0];
    assert.equal(done.headline, retelling.headline);
    assert.equal(done.deck, retelling.deck);
    assert.match(done.body_text, /^Paragraph A/);
    assert.equal(done.metadata_json.reportedBy, 'PokerNews', 'the outlet stays credited as the source');
    const edited = O.printableVaultItems([{ ...outletStory, body_text: `${outletStory.body_text}\n\nAn update.`, metadata_json: { ourWords: ours } }])[0];
    assert.equal(edited.ourWords, false, 'a changed source is retold again');
    const ours2 = { id: 'x', section: 'kings_club_tournament', source_type: 'kings_club_tournament', body_text: 'Ours.' };
    assert.equal(O.printableVaultItems([ours2])[0], ours2, 'our own stories are untouched');

    const copied = { ...retelling, body: `${outletStory.body_text}\n\n${retelling.body}` };
    assert.equal(O.validateOurWords(outletStory, copied), null, 'a retelling that copies twelve words in a row is refused');
    assert.equal(O.validateOurWords(outletStory, { ...retelling, body: '' }), null, 'a cover story needs its body');
    assert.equal(O.validateOurWords(outletStory, { ...retelling, deck: 'Too short.' }), null);
    assert.equal(O.validateOurWords(outletStory, { ...retelling, headline: 'Miao Wins \u2014 Again' }), null, 'no dashes');
});

test('OWN 2: the quality gate refuses a page that prints an outlet\u2019s own words', async () => {
    const G = await import('../src/lib/magazine/magazineQualityGate.mjs');
    const page = (paragraphs) => ({ pageNumber: 12, kind: 'cover_feature', headline: 'H', paragraphs });
    const copied = G.auditMagazineManifest({ pages: [page([outletStory.body_text.split('\n\n')[0]])] }, { vaultItems: [outletStory] });
    assert.ok(copied.blocking.some((b) => b.code === 'copied_text' && b.pageNumber === 1), 'copied words block the release');
    const clean = G.auditMagazineManifest({ pages: [page(retelling.body.split('\n\n'))] }, { vaultItems: [outletStory] });
    assert.ok(!clean.blocking.some((b) => b.code === 'copied_text'), 'our retelling passes');
    assert.match(G.pagePrintedText({ items: [{ summary: 'a' }], paragraphs: ['b'], pullQuote: 'c' }), /a[\s\S]*b|b[\s\S]*a/);
});

test('OWN 3: every production compile reads printable text, and the daily refresh retells the month', async () => {
    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /vaultItems: printableVaultItems\(vaultItems\),\n            overrides: effectiveOverrides,/);
    assert.match(compiler, /runMagazineQualityGate\(builtManifest, \{\n            vaultItems,/, 'the gate audits against the raw rows');
    const api = read('pages/api/news/magazine.js');
    const calls = api.match(/buildMagazineManifestFromVault\(\{[\s\S]*?vaultItems[^,\n]*/g) || [];
    assert.ok(calls.length >= 1 && calls.every((c) => /vaultItems: printableVaultItems\(vaultItems\)/.test(c)), 'the email preview builds from printable text too');
    assert.match(api, /ownWords = await desk\(sb, \{ period, limit: 48, startWithinMs: 50_000 \}\);/);
    for (const dir of ['src', 'pages', 'scripts']) {
        const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(m?js|jsx?|tsx?)$/.test(e.name) ? [`${d}/${e.name}`] : []));
        const files = walk(dir);
        assert.ok(files.length > 20, `expected the ${dir} tree, found ${files.length} files`);
        for (const f of files) {
            const src = read(f);
            if (!src.includes('buildMagazineManifestFromVault(')) continue;
            if (f === 'src/lib/magazine/magazineCompiler.mjs') continue;
            assert.match(src, /printableVaultItems\(/, `${f} builds an issue: it must read printable text`);
        }
    }

    const O = await import('../src/lib/magazine/ownWords.mjs');
    const updates = [];
    const sb = {
        from: () => ({
            select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [outletStory, { ...outletStory, id: 'v2', section: 'news_brief', headline: 'A Second Story About A Tournament Final', body_text: '' }], error: null }) }) }) }),
            update: (row) => ({ eq: async (_c, id) => { updates.push([id, row]); return { error: null }; } }),
        }),
    };
    const writer = async ({ user }) => {
        if (/These versions were refused/.test(user)) {
            assert.match(user, /"id":"v2","problem":"headline is 1 characters, allowed 12 to 100"/, 'it is told what to correct');
            assert.doesNotMatch(user, /"id":"v1"/, 'a story that passed is not asked for again');
            return '{"stories":[]}';
        }
        assert.match(user, /"bodyWords":"45 to 85"/, 'a body as long as the source can carry');
        return JSON.stringify({ stories: [{ id: 'v1', ...retelling }, { id: 'v2', headline: 'x', deck: 'y', body: '' }] });
    };
    const out = await O.runOwnWordsDesk(sb, { period: '2026-12', apiKey: 'k', writer });
    assert.deepEqual([out.queued, out.retold, out.rejected], [2, 1, 1]);
    assert.equal(updates[0][0], 'v1');
    assert.equal(updates[0][1].metadata_json.ourWords.headline, retelling.headline);
    assert.equal(updates[0][1].metadata_json.byline, 'PokerNews', 'the row keeps its other metadata');
    assert.equal(updates[1][0], 'v2');
    assert.equal(updates[1][1].metadata_json.ourWordsRefused.times, 1);
    assert.match(updates[1][1].metadata_json.ourWordsRefused.reason, /headline is/, 'the row says why it was refused');
    const noKey = await O.runOwnWordsDesk(sb, { period: '2026-12', apiKey: '', writer });
    assert.deepEqual(noKey.errors, ['writer key missing'], 'a missing key is a failed run, so the owner hears about it');
});

// OWN 5 (2026-12-25). Why it broke: every full story was asked for 140 words,
// also from a source of one sentence; a refused story was dropped with no reason
// kept and went first again, so 51 of them held back 169 that were never tried.
test('OWN 5: a story is asked for what its source can carry, says why it was refused, and waits its turn', async () => {
    const O = await import('../src/lib/magazine/ownWords.mjs');
    const text = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
    const full = (id, n, extra = {}) => ({ ...outletStory, id, headline: `Outlet Headline ${id}`, body_text: text(n), ...extra });
    assert.equal(O.ownWordsBodyRange(full('a', 12)), null, 'one sentence is printed as a brief, never padded');
    assert.equal(O.ownWordsBodyRange({ ...full('b', 300), section: 'news_brief' }), null);
    for (const n of [40, 60, 100, 150, 200, 330, 900]) {
        const r = O.ownWordsBodyRange(full('c', n));
        assert.ok(r.floor < r.min && r.min + 40 <= r.max, `${n} words: what is asked for is accepted, with room (${JSON.stringify(r)})`);
        assert.ok(r.min <= Math.max(45, n), `${n} words: never more than the source says`);
        assert.ok(r.floor >= 30 && r.max <= 480);
    }
    const brief = O.checkOurWords(full('d', 12), { ...retelling, body: '' });
    assert.ok(brief.words, brief.reason);
    assert.equal(brief.words.body, '');
    assert.ok(O.currentOurWords({ ...full('d', 12), metadata_json: { ourWords: { ...brief.words } } }), 'and it prints');
    assert.match(O.checkOurWords(outletStory, { ...retelling, body: 'Too short.' }).reason, /body is 2 words, write 45 to 85/);
    assert.match(O.checkOurWords(outletStory, { ...retelling, body: outletStory.body_text }).reason, /copies the source: "/);

    const tried = full('old', 200);
    tried.metadata_json = { ourWordsRefused: { source: O.sourceFingerprint(tried), times: 1 } };
    const changed = full('new', 200);
    changed.metadata_json = { ourWordsRefused: { source: 'an older version', times: 9 } };
    const small = full('small', 0, { section: 'news_brief' });
    assert.deepEqual(O.ownWordsQueue([tried, small, changed], 9).map((r) => r.id), ['new', 'small', 'old']);
    const { mergePreservedFlags } = await import('../src/lib/magazine/vaultHarvester.mjs');
    const prev = { ...tried, source_id: 's' };
    const again = mergePreservedFlags({ ...prev, metadata_json: {} }, new Map([['poker_news::s', prev]]));
    assert.equal(again.metadata_json.ourWordsRefused.times, 1, 'a re-harvest does not send it to the front again');
});

// OWN 6 (2026-12-25). Why it broke: nothing read the figures of a retelling. The
// backup writer spelled them out in 84 of 257 stories, and the issue passed.
test('OWN 6: figures print in digits, only the source\u2019s own, and a banked story that breaks this is written again', async () => {
    const O = await import('../src/lib/magazine/ownWords.mjs');
    const src = { ...outletStory, headline: 'Six Left In $10,400 WPT Championship', deck: '1,710 entrants played for $3,200,000 and a $100K bonus.', body_text: 'JC Tran took 27th for $92,000. The second bracelet was his. Miao has 66,000,000 in chips and 14.9 million in winnings.' };
    const ok = (t) => assert.equal(O.figureProblem(src, t), '', t);
    const bad = (t, why) => assert.match(O.figureProblem(src, t), why, t);
    ['1,710 entrants', '1710 entrants', 'a $3.2 million prize', '$3,200,000', '$100,000 bonus', 'a $100K bonus', '27th place', '6 players remain', 'six players remain', 'his 2nd bracelet', '66 million chips', '$14.9 million', 'in 2026', 'twenty bracelets', 'one of the best', 'a three part promotion'].forEach(ok);
    bad('one thousand seven hundred ten entrants', /spells out a figure: "one thousand"/);
    bad('two point four two zero million dollars', /spells out/);
    bad('twenty eight players', /spells out/);
    bad('twenty-seventh place', /spells out/);
    bad('$2.4 million', /figure 2\.4 million is not in the source/);
    bad('1,711 entrants', /figure 1,711 is not in the source/);
    bad('$3.2 billion', /3\.2 billion/);
    bad('he is 41', /figure 41/);
    assert.equal(O.figureProblem({ ...src, body_text: 'Thirty-six hands later twenty eight were left, for a million.' }, 'After 36 hands 28 were left for $1 million'), '');

    const named = (t) => O.nameProblem({ ...src, body_text: `${src.body_text} Played on Dec. 11 in Nassau by Hagstr\u00f6m.` }, t);
    ['The win went to JC Tran in Nassau.', 'It ended in December.', 'The World Series of Poker crowned Hagstrom\u2019s run.', 'He won. Nobody else came close.'].forEach((t) => assert.equal(named(t), '', t));
    assert.match(named('He leads Benny Glaser in the race.'), /"Benny" is not named in the source/);
    assert.match(named('The win made the Swedish player rich.'), /"Swedish"/);
    assert.match(named('It ended in October.'), /"October"/);
    assert.match(O.checkOurWords(outletStory, { ...retelling, deck: retelling.deck.replace('Las Vegas', 'old Monaco') }).reason, /"Monaco" is not named/);

    const spelled = { headline: 'Miao Leads The Final Table In Las Vegas', deck: 'All 1,999 entrants came.', body: 'x', source: O.sourceFingerprint(src) };
    const row = { ...src, metadata_json: { ourWords: spelled } };
    assert.equal(O.currentOurWords(row), null);
    assert.equal(O.printableVaultItems([row])[0].deck, '', 'it does not print');
    assert.equal(O.ownWordsQueue([row], 5).length, 1, 'it is written again');
    assert.ok(O.currentOurWords({ ...src, metadata_json: { ourWords: { ...spelled, deck: 'All 1,710 entrants came.' } } }));
    assert.match(O.buildOwnWordsPrompt([src]).system, /never add one the source does not give/);
});

test('OWN 7: figures are set in code, whichever writer wrote them', async () => {
    const O = await import('../src/lib/magazine/ownWords.mjs');
    const as = {
        'drew one thousand seven hundred ten entrants': 'drew 1,710 entrants',
        'two point four two zero million dollars': '$2.42 million',
        'a ten thousand four hundred dollar event': 'a $10,400 event',
        'one hundred and five entries': '105 entries',
        'twenty eight players in twenty-seventh place': '28 players in 27th place',
        'sixty six million chips': '66 million chips',
        'three hundred seventy thousand dollars': '$370,000',
        'a 17758000 dollar prize pool and 1710 entries': 'a $17,758,000 prize pool and 1,710 entries',
        '$100,000 dollars': '$100,000',
        'twenty first, twenty second, twenty third and thirty eleven': '21st, 22nd, 23rd and thirty eleven',
        'In 2026 the 2026 entrants': 'In 2026 the 2,026 entrants',
        'the two thousand twenty seven championship': 'the 2027 championship',
        'two thousand thirty three entries': '2,033 entries',
        'fifty million eight hundred twenty five thousand dollars': '$50,825,000',
        'two million six hundred thousand': '2,600,000',
        'six players, one bracelet and a three part plan': 'six players, one bracelet and a three part plan',
        '$2.42 million, 1,316 entries, 9.5 million, 100K, Day 5': '$2.42 million, 1,316 entries, 9.5 million, 100K, Day 5',
        'one or two million reasons': 'one or 2 million reasons',
        '888poker and 21.5 percent of 303438 dollars': '888poker and 21.5 percent of $303,438',
    };
    for (const [from, to] of Object.entries(as)) assert.equal(O.setFigures(from), to);
    for (const t of Object.values(as)) assert.equal(O.setFigures(t), t, 'set once is set for good');
    const src = { ...outletStory, body_text: '', section: 'news_brief', deck: '1,710 entrants played for $2,420,000.' };
    const row = { ...src, metadata_json: { ourWords: { headline: 'A Record Field Plays In Las Vegas', deck: 'One thousand seven hundred ten entrants played for 2420000 dollars.', body: '', source: O.sourceFingerprint(src) } } };
    assert.equal(O.printableVaultItems([row])[0].deck, '1,710 entrants played for $2,420,000.', 'a story banked earlier prints right too');
});

test('OWN 8: a banked retelling is checked as it prints, so a figure set in code cannot bring back the outlet\u2019s sentence', async () => {
    const O = await import('../src/lib/magazine/ownWords.mjs');
    // December 2026 page 12: banked as "eight million dollars", printed as "$8 million".
    const src = { ...outletStory, section: 'news_brief', body_text: '', headline: 'How Profitable Was The Festival', deck: 'Alex Foxen won the $26,000 Super Main Event for $8 million and the WSOP Player of the Year title at WSOP Paradise 2026.' };
    const banked = { headline: 'Foxen Takes The Festival Title In Nassau', deck: 'Alex Foxen won the $26,000 Super Main Event for eight million dollars and the WSOP Player of the Year title.', body: '', source: O.sourceFingerprint(src) };
    assert.match(O.printedTextProblem(src, { ...banked, deck: O.setFigures(banked.deck) }), /copies the source: "alex foxen won the \$26 000 super main event for \$8 million"/);
    const row = { ...src, metadata_json: { ourWords: banked } };
    assert.equal(O.currentOurWords(row), null, 'it does not print');
    assert.equal(O.printableVaultItems([row])[0].deck, '', 'the page carries the headline and facts only');
    assert.equal(O.ownWordsQueue([row], 5).length, 1, 'and it is written again');
    assert.match(O.checkOurWords(src, banked).reason, /copies the source/, 'the writer\u2019s answer meets the same check');
    // One check both ways: the writer's check and the banked check call the same function.
    const code = read('src/lib/magazine/ownWords.mjs');
    const fn = (name) => code.slice(code.indexOf(`export function ${name}(`), code.indexOf('\n}\n', code.indexOf(`export function ${name}(`)));
    assert.match(fn('checkOurWords'), /printedTextProblem\(item, \{ headline, deck, body \}\)/);
    assert.match(fn('currentOurWords'), /printedTextProblem\(item, ow\)/);
    assert.doesNotMatch(fn('currentOurWords'), /copiedRunFrom|figureProblem|nameProblem/, 'no second, drifting copy of the rules');
});

test('ART 1: a photo taken from another story prints with its credit but never that story\u2019s headline as its caption', () => {
    const code = read('src/lib/magazine/magazineArtDirection.mjs');
    const pool = code.slice(code.indexOf('const takeFromPool'), code.indexOf('// Pass 2'));
    assert.match(pool, /role: 'photo', caption: '' \}/);
    assert.doesNotMatch(pool, /caption: best\.headline/);
});

test('OWN 4: a re-harvest keeps our own retelling, and print drops it once the outlet story changes', async () => {
    const { mergePreservedFlags } = await import('../src/lib/magazine/vaultHarvester.mjs');
    const { sourceFingerprint, currentOurWords } = await import('../src/lib/magazine/ownWords.mjs');
    const row = {
        section: 'news_brief',
        source_type: 'poker_news',
        source_id: 'story-1',
        headline: 'A Final Table In Las Vegas',
        body_text: 'The outlet wrote this story about a final table in Las Vegas last night.',
        metadata_json: {},
    };
    const ourWords = { source: sourceFingerprint(row), headline: 'Las Vegas Crowns A Champion', deck: 'Our own retelling of the night.' };
    const prev = { ...row, metadata_json: { ourWords } };
    const merged = mergePreservedFlags({ ...row, metadata_json: {} }, new Map([['poker_news::story-1', prev]]));
    assert.deepEqual(merged.metadata_json.ourWords, ourWords, 'the harvest kept the banked retelling');
    assert.ok(currentOurWords(merged), 'unchanged outlet story: the retelling prints');
    const changed = mergePreservedFlags({ ...row, body_text: 'The outlet rewrote the whole story with new facts.', metadata_json: {} }, new Map([['poker_news::story-1', prev]]));
    assert.equal(currentOurWords(changed), null, 'changed outlet story: the old retelling never prints');
});

// PRINT 4 (2026-12-22). Why it broke: the press PDF drew every word in jsPDF's
// standard fonts (helvetica, times, courier), which are never embedded, and
// jsPDF also wrote all 14 standard font dictionaries into the file; a
// commercial printer rejects or flags a PDF with unembedded fonts.
test('PRINT 4: the press edition embeds every font it draws with; the reader PDF is unchanged', async (t) => {
    const P = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    const src = read('src/lib/magazine/magazinePdfBuilder.mjs');

    // The font files ship with their licence.
    const files = Object.values(P.PRESS_FONT_FILES).map((f) => f.file);
    assert.equal(new Set(files).size, files.length);
    for (const file of files) {
        const bytes = fs.readFileSync(path.join(root, 'fonts', 'press', file));
        assert.ok(bytes.length > 100_000, `${file} is the whole font`);
        assert.equal(bytes.readUInt32BE(0), 0x00010000, `${file} is TrueType`);
        // Literal path: a partial path becomes a tracer wildcard on the prefix.
        assert.ok(src.includes(`path.join(process.cwd(), 'fonts', 'press', '${file}')`), `${file} is read from a literal path`);
    }
    const ofl = read('fonts/press/OFL.txt');
    assert.match(ofl, /SIL OPEN FONT LICENSE Version 1\.1/);
    assert.match(ofl, /Reserved Font Name Liberation/);

    // next.config traces the folder into the route, and no exclude strips it.
    const nextConfig = read('next.config.js');
    const includes = nextConfig.slice(nextConfig.indexOf('outputFileTracingIncludes: {'), nextConfig.indexOf('experimental: {'));
    assert.match(includes, /'pages\/api\/news\/magazine-pdf': \['fonts\/press\/\*\*\/\*'\]/);
    const excludes = nextConfig.slice(nextConfig.indexOf('outputFileTracingExcludes: {'), nextConfig.indexOf('outputFileTracingIncludes: {'));
    assert.doesNotMatch(excludes, /fonts\//);

    // Every family/style the builder draws with has an embedded press font.
    const calls = [...src.matchAll(/\.setFont\(\s*'([a-z]+)'\s*,\s*'([a-z]+)'\s*\)/g)].map((m) => `${m[1]}:${m[2]}`);
    const allCalls = (src.match(/\bdoc\.setFont\(/g) || []).length;
    assert.ok(calls.length >= 90, `found ${calls.length} setFont calls`);
    assert.equal(calls.length, allCalls, 'every doc.setFont names its family and style literally, so this law sees it');
    for (const key of new Set(calls)) {
        const [family, style] = key.split(':');
        assert.ok(P.pressFontFor(family, style), `setFont('${family}', '${style}') has an embedded press font`);
    }
    assert.equal(P.pressFontFor('courier', 'bold'), null, 'a style that is not shipped is not faked');

    // Press mode routes setFont to the embedded fonts; an unlisted one throws.
    const fonts = P.loadPressFontsBase64();
    const log = { vfs: [], add: [], set: [] };
    const fake = {
        addFileToVFS: (name, b64) => log.vfs.push([name, b64.length]),
        addFont: (...a) => log.add.push(a),
        setFont(...a) { log.set.push(a); return this; },
    };
    P.installPressFonts(fake, fonts);
    assert.deepEqual(log.vfs.map((v) => v[0]).sort(), [...files].sort());
    assert.ok(log.vfs.every((v) => v[1] > 100_000));
    assert.ok(log.add.every((a) => a[2] === 'normal' && a[3] === 'Identity-H'), 'Identity-H TrueType, embedded as a subset');
    assert.deepEqual(log.set[0], ['LiberationSans-Regular', 'normal'], 'jsPDF\u2019s default helvetica is replaced before anything is drawn');
    for (const key of new Set(calls)) {
        const [family, style] = key.split(':');
        fake.setFont(family, style);
        const [name] = log.set.at(-1);
        assert.match(name, /^Liberation(Sans|Serif|Mono)-/, `${key} draws in ${name}`);
    }
    fake.setFont('courier', 'normal');
    assert.deepEqual(log.set.at(-1), ['LiberationMono-Regular', 'normal']);
    fake.setFont('times', 'bolditalic');
    assert.deepEqual(log.set.at(-1), ['LiberationSerif-BoldItalic', 'normal']);
    assert.throws(() => fake.setFont('symbol', 'normal'), (e) => e.code === 'PRESS_FONTS_MISSING');
    assert.throws(() => fake.setFont('courier', 'bold'), (e) => e.code === 'PRESS_FONTS_MISSING');

    // A font that cannot be read stops the press build, loudly.
    assert.throws(
        () => P.loadPressFontsBase64({ cache: false, readFile: () => { throw new Error('ENOENT'); } }),
        (e) => e.code === 'PRESS_FONTS_MISSING' && e.pressReport.fontsEmbedded === false && /not built with unembedded fonts/.test(e.message)
    );
    assert.equal(P.summarizePressReport([]).fontsEmbedded, false, 'embedded only when the built file proves it');
    assert.equal(P.summarizePressReport([], { fontsEmbedded: true }).fontsEmbedded, true);
    assert.equal(P.pdfFontsAllEmbedded('/FontDescriptor /FontFile2 9 0 R /BaseFont /LiberationSans'), true);
    assert.equal(P.pdfFontsAllEmbedded('/FontFile2 9 0 R /BaseFont /Helvetica /Subtype /Type1'), false);
    assert.equal(P.pdfFontsAllEmbedded('/BaseFont /LiberationSans'), false, 'no font program, not embedded');

    // Wiring: fonts load before drawing, only press installs them, and the
    // built file is checked before it leaves.
    assert.match(src, /const pressFonts = press \? loadPressFontsBase64\(\) : null;/);
    assert.match(src, /\.\.\.\(press \? \{ putOnlyUsedFonts: true \} : \{\}\),/, 'the reader PDF keeps jsPDF\u2019s defaults');
    assert.match(src, /if \(press\) \{\n        doc\.__smarterPress = true;\n        doc\.__pressReport = \[\];\n        installPressFonts\(doc, pressFonts\);/);
    assert.equal((src.match(/installPressFonts\(doc, pressFonts\)/g) || []).length, 1);
    assert.match(src, /const fontsEmbedded = pdfFontsAllEmbedded\(out\);[\s\S]{0,200}if \(!fontsEmbedded\) \{/);
    const route = read('pages/api/news/magazine-pdf.js');
    assert.match(route, /fonts-embedded=\$\{r\.fontsEmbedded === true\}/);
    assert.match(route, /if \(err\?\.code === 'PRESS_FONTS_MISSING'\) \{[\s\S]{0,200}'X-Press-Preflight', 'fonts-embedded=false'/);

    const hasJspdf = await import('jspdf').then(() => true, () => false);
    if (!hasJspdf) {
        t.skip('jspdf is not installed here; CI builds both files');
        return;
    }
    const pages = Array.from({ length: 4 }, (_, i) => ({
        pageNumber: i + 1,
        kind: i === 0 ? 'front_cover' : i === 3 ? 'back_cover' : 'cover_feature',
        headline: `Page ${i + 1}`,
        paragraphs: ['A short paragraph about the event.'],
    }));
    const manifest = { slug: '2026-11', title: 'Test', pageCount: 4, pages };
    const press = await P.buildMagazineIssuePdfBuffer(manifest, { embedImages: false, press: true });
    const pressText = press.toString('latin1');
    assert.match(pressText, /\/FontFile2 \d+ 0 R/, 'the press file carries the font programs');
    assert.doesNotMatch(pressText, /\/BaseFont \/(Helvetica|Times|Courier)/, 'no standard font in the press file');
    assert.doesNotMatch(pressText, /\/Subtype \/Type1\b/);
    assert.match(pressText, /\/BaseFont \/LiberationSans/);
    assert.equal(press.pressReport.fontsEmbedded, true);
    const reader = await P.buildMagazineIssuePdfBuffer(manifest, { embedImages: false });
    const readerText = reader.toString('latin1');
    assert.match(readerText, /\/BaseFont \/Helvetica/, 'the reader PDF is unchanged');
    assert.doesNotMatch(readerText, /\/FontFile2/);
    assert.equal(reader.pressReport, undefined);
});
