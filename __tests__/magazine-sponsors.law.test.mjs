/**
 * MAGAZINE SPONSOR PAGES: THE LAWS (Dan, 2026-12-22).
 *
 * Dan approved selling three pages of every issue: the inside front cover
 * (p. 2), the inside back cover (p. 47) and the back cover (p. 48). Until a
 * page is sold it prints our own house ad. These laws pin:
 *
 *   1. An unsold slot keeps the house ad, untouched.
 *   2. An approved placement replaces only its own page; page count, numbers
 *      and kinds never change.
 *   3. Drafts and withdrawn placements never print.
 *   4. The tracked redirect refuses anything that is not an approved uuid,
 *      and never sends a reader to a link that is not https.
 *   5. Only https sponsor links are accepted (javascript:, data:, http: refused).
 *   6. The manifest schema keeps meta.sponsor.
 *   7. The table is service-role only: RLS on, no anon or authenticated grant.
 *   8. The quality gate refuses a sponsored page off its slot, unlabelled, or
 *      linked anywhere but the tracked redirect, and holds the issue when the
 *      sponsor read failed.
 *   9. The compile prints approved placements before the gate; admin changes
 *      need a signed-in admin; renderer and PDF label a sold page.
 *
 * Pure: no database, no network. Run:
 *   node --test __tests__/magazine-sponsors.law.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    SPONSOR_SLOTS,
    SPONSOR_HEADLINE_PRINT_MAX,
    adjustTocForSponsors,
    applySponsorPlacements,
    auditSponsorPages,
    buildSponsorDraftRow,
    isSafeSponsorTarget,
    loadApprovedSponsorPlacements,
    resolveSponsorClick,
    validateSponsorPlacement,
    withSponsorPlacements,
} from '../src/lib/magazine/sponsorPlacements.mjs';
import { buildMagazineManifestFromVault, compileMonthlyMagazineIssue } from '../src/lib/magazine/magazineCompiler.mjs';
import { normalizeIssueManifest } from '../src/lib/magazine/magazineSchema.mjs';
import {
    MAGAZINE_HEADLINE_MAX,
    MAGAZINE_PAGE_BUDGETS,
    runMagazineQualityGate,
} from '../src/lib/magazine/magazineQualityGate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const PERIOD = '2026-12';
const ID_FRONT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const ID_BACK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const ID_INSIDE_BACK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const ADMIN = '55555555-5555-4555-8555-555555555555';

function placement(over = {}) {
    return {
        id: ID_BACK,
        issue_period: PERIOD,
        slot: 'back_cover',
        sponsor_name: 'Acme Felt Co.',
        headline: 'Tables Built For The Long Session',
        body: 'Hand stitched felt, built to last.',
        cta_label: 'Shop Acme',
        target_url: 'https://acme.example/felt',
        art_url: null,
        status: 'approved',
        approved_by: ADMIN,
        approved_at: '2026-12-20T00:00:00Z',
        ...over,
    };
}

function houseManifest() {
    return buildMagazineManifestFromVault({ issueNumber: 3, volumeNumber: 1, issuePeriod: PERIOD, vaultItems: [], overrides: {} });
}

const blockingCodes = (manifest) => runMagazineQualityGate(manifest, {}).report.blocking.map((b) => `${b.pageNumber}:${b.code}`).sort();

test('LAW 1: an unsold slot keeps the house ad exactly as it was', () => {
    const m = houseManifest();
    const none = applySponsorPlacements(m.pages, [], { siteOrigin: 'https://smarter.poker', period: PERIOD });
    assert.equal(none.applied.length, 0);
    none.pages.forEach((p, i) => assert.equal(p, m.pages[i], `page ${i + 1} is the same object`));
    const through = withSponsorPlacements(m, [], { siteOrigin: 'https://smarter.poker', period: PERIOD });
    assert.deepEqual(through.pages, m.pages, 'no sponsor: every page, house ads included, is unchanged');
    assert.deepEqual(through.toc, m.toc, 'no sponsor: the contents are unchanged');
    for (const slot of Object.values(SPONSOR_SLOTS)) {
        const page = through.pages[slot.pageNumber - 1];
        assert.equal(page.kind, slot.kind);
        assert.equal(page.meta?.sponsor, undefined, `p. ${slot.pageNumber} carries no sponsor while unsold`);
    }
});

test('LAW 2: an approved placement replaces only its own page; the 48-page plan never changes', () => {
    const m = houseManifest();
    for (const [slot, def] of Object.entries(SPONSOR_SLOTS)) {
        const s = withSponsorPlacements(m, [placement({ slot, id: ID_FRONT })], { siteOrigin: 'https://smarter.poker', period: PERIOD });
        assert.equal(s.pages.length, 48);
        assert.deepEqual(s.pages.map((p) => `${p.pageNumber}:${p.kind}`), m.pages.map((p) => `${p.pageNumber}:${p.kind}`));
        s.pages.forEach((p, i) => {
            if (i + 1 === def.pageNumber) return;
            assert.deepEqual(p, m.pages[i], `${slot}: page ${i + 1} is untouched`);
        });
        const sold = s.pages[def.pageNumber - 1];
        assert.deepEqual(sold.meta.sponsor, { id: ID_FRONT, name: 'Acme Felt Co.', slot });
        assert.equal(sold.headline, 'Tables Built For The Long Session');
        assert.deepEqual(sold.paragraphs, ['Hand stitched felt, built to last.']);
        assert.equal(sold.ctaLabel, 'Shop Acme');
        assert.equal(sold.ctaUrl, `https://smarter.poker/go/s/${ID_FRONT}`);
        assert.equal(sold.qrUrl, `https://smarter.poker/go/s/${ID_FRONT}`);
        assert.equal(sold.showQr, true);
        assert.equal(sold.runningHeader, 'Advertisement');
        assert.deepEqual(sold.items, [], 'none of our house rows print on a sold page');
        assert.deepEqual(sold.stats, [], 'none of our house figures print on a sold page');
        assert.equal(sold.imageRole, 'none', 'no sponsor art: none of our house art either');
        assert.equal(sold.meta.ctaVariant, undefined);
    }
    // Sponsor art we host prints; art from anyone else's site never does.
    const hosted = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/sponsors/acme.jpg';
    const withArt = withSponsorPlacements(m, [placement({ art_url: hosted })], { siteOrigin: 'https://smarter.poker', period: PERIOD });
    assert.equal(withArt.pages[47].imageUrl, hosted);
    assert.equal(withArt.pages[47].imageRole, 'photo');
    assert.equal(withArt.pages[47].imageRights, 'licensed');
    assert.ok(validateSponsorPlacement(placement({ art_url: 'https://acme.example/art.jpg' })).includes('art_url_not_hosted'));
});

test('LAW 2b: a sold inside back cover takes p. 47 out of the contents entry for pp. 46-47', () => {
    const m = houseManifest();
    const s = withSponsorPlacements(m, [placement({ slot: 'inside_back', id: ID_INSIDE_BACK })], { siteOrigin: 'https://smarter.poker', period: PERIOD });
    const entry = s.toc.find((e) => e.kind === 'cardroom_bundle_cta');
    assert.equal(entry.pageNumber, 46);
    assert.equal(entry.endPageNumber, 46);
    assert.doesNotMatch(entry.title, /cardroom/i);
    assert.deepEqual(adjustTocForSponsors(m.toc, [{ slot: 'back_cover' }]), m.toc, 'other slots leave the contents alone');
});

test('LAW 3: drafts and withdrawn placements never print, nor another month, nor a second sponsor on one slot', () => {
    const m = houseManifest();
    for (const status of ['draft', 'withdrawn', 'approvedish', undefined]) {
        const r = applySponsorPlacements(m.pages, [placement({ status })], { siteOrigin: 'https://smarter.poker', period: PERIOD });
        assert.equal(r.applied.length, 0, `status ${status} never prints`);
        r.pages.forEach((p, i) => assert.equal(p, m.pages[i]));
    }
    const other = applySponsorPlacements(m.pages, [placement({ issue_period: '2026-11' })], { period: PERIOD });
    assert.equal(other.applied.length, 0);
    const two = applySponsorPlacements(
        m.pages,
        [placement({ id: ID_FRONT, approved_at: '2026-12-01T00:00:00Z' }), placement({ id: ID_BACK, approved_at: '2026-12-02T00:00:00Z' })],
        { period: PERIOD }
    );
    assert.equal(two.applied.length, 1);
    assert.equal(two.applied[0].id, ID_FRONT, 'the first approved keeps the slot');
    assert.deepEqual(two.skipped[0].reasons, ['slot_taken']);
    const invalid = applySponsorPlacements(m.pages, [placement({ target_url: 'http://acme.example' })], { period: PERIOD });
    assert.equal(invalid.applied.length, 0, 'an approved row that fails a print check stays a house ad');
    assert.ok(invalid.skipped[0].reasons.includes('target_url_not_https'));
});

test('LAW 4: the tracked redirect counts and sends only approved https links', async () => {
    let calls = 0;
    const rpcReturning = (data) => async (fn, args) => {
        calls += 1;
        assert.equal(fn, 'fn_magazine_sponsor_click');
        assert.ok(args.p_id);
        return { data, error: null };
    };
    assert.equal(await resolveSponsorClick('not-a-uuid', rpcReturning('https://acme.example')), null);
    assert.equal(await resolveSponsorClick("x' or 1=1", rpcReturning('https://acme.example')), null);
    assert.equal(calls, 0, 'a non-uuid never reaches the database');
    assert.equal(await resolveSponsorClick(ID_BACK, rpcReturning(null)), null, 'draft, withdrawn or unknown: the function returns nothing');
    assert.equal(await resolveSponsorClick(ID_BACK, async () => ({ data: null, error: { message: 'x' } })), null);
    assert.equal(await resolveSponsorClick(ID_BACK, async () => { throw new Error('down'); }), null);
    assert.equal(await resolveSponsorClick(ID_BACK, rpcReturning('javascript:alert(1)')), null);
    assert.equal(await resolveSponsorClick(ID_BACK, rpcReturning('http://acme.example')), null);
    assert.equal(await resolveSponsorClick(ID_BACK, rpcReturning('https://acme.example/felt')), 'https://acme.example/felt');

    const page = read('pages/go/s/[id].js');
    assert.match(page, /isSponsorUuid\(id\)\) return \{ notFound: true \}/);
    assert.match(page, /resolveSponsorClick\(id,/);
    assert.match(page, /statusCode: 302/);
    assert.match(page, /if \(!target\) return \{ notFound: true \}/);
    assert.doesNotMatch(page, /query\??\.(url|to|target|next|redirect)/i, 'the destination never comes from the request');
    assert.doesNotMatch(page, /eyJ|sb_secret_|service_role_key\s*[:=]\s*['"]/i, 'no key in code');
    assert.match(read('middleware.ts'), /'\/go\/s\/',/, 'a printed QR reaches the redirect from anywhere, like the magazine');

    const sql = read('supabase/migrations/20261222180927_magazine_sponsor_placements.sql');
    const fn = sql.slice(sql.indexOf('CREATE FUNCTION public.fn_magazine_sponsor_click'));
    assert.match(fn, /AND status = 'approved'/, 'the click function counts and returns approved rows only');
    assert.match(fn, /RETURNING target_url/);
});

test('LAW 5: only https sponsor links are accepted', () => {
    for (const bad of [
        'javascript:alert(1)',
        'JAVASCRIPT:alert(1)',
        'data:text/html,<script>1</script>',
        'http://acme.example',
        '//acme.example',
        '/hub',
        'https://user:pass@acme.example',
        'https://acme example.com',
        'https://localhost',
        '',
    ]) {
        assert.equal(isSafeSponsorTarget(bad), false, bad);
        assert.ok(validateSponsorPlacement(placement({ target_url: bad })).includes('target_url_not_https'), bad);
    }
    assert.equal(isSafeSponsorTarget('https://acme.example/felt?x=1'), true);
    assert.ok(validateSponsorPlacement(placement({ target_url: 'https://smarter.poker/go/s/' + ID_FRONT })).includes('target_url_loops'));
    assert.deepEqual(validateSponsorPlacement(placement()), []);
    // The printed limits are the gate's own.
    assert.equal(SPONSOR_HEADLINE_PRINT_MAX, MAGAZINE_HEADLINE_MAX);
    for (const def of Object.values(SPONSOR_SLOTS)) assert.equal(def.paraBudget, MAGAZINE_PAGE_BUDGETS[def.kind].para, def.kind);
    assert.ok(validateSponsorPlacement(placement({ body: 'x'.repeat(139) + '.' + ' More words.' })).includes('body_too_long_for_slot'));
    assert.ok(validateSponsorPlacement(placement({ body: 'No full stop' })).includes('body_sentence_end'));
    // An admin's create never sets status, approval or clicks.
    const draft = buildSponsorDraftRow({ ...placement(), status: 'approved', approved_by: ADMIN, clicks: 99, id: ID_FRONT });
    assert.equal(draft.status, 'draft');
    assert.equal(draft.approved_by, undefined);
    assert.equal(draft.clicks, undefined);
    assert.equal(draft.id, undefined);
});

test('LAW 6: the manifest schema keeps meta.sponsor', () => {
    const m = houseManifest();
    const s = withSponsorPlacements(m, [placement()], { siteOrigin: 'https://smarter.poker', period: PERIOD });
    const again = normalizeIssueManifest(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(again.pages[47].meta.sponsor, { id: ID_BACK, name: 'Acme Felt Co.', slot: 'back_cover' });
    assert.deepEqual(again.meta.sponsors.applied[0], { id: ID_BACK, slot: 'back_cover', pageNumber: 48, name: 'Acme Felt Co.' });
    const odd = normalizeIssueManifest({ issuePeriod: PERIOD, pages: [{ pageNumber: 1, kind: 'front_cover', meta: { sponsor: 'x', other: 1 } }] });
    assert.deepEqual(odd.pages[0].meta, { sponsor: { id: '', name: '', slot: '' }, other: 1 }, 'a malformed mark is kept so the gate refuses it');
    const plain = normalizeIssueManifest({ issuePeriod: PERIOD, pages: [{ pageNumber: 1, kind: 'front_cover', meta: { other: 1 } }] });
    assert.deepEqual(plain.pages[0].meta, { other: 1 }, 'a page without a sponsor keeps its meta as it was');
});

test('LAW 7: the sponsor table is service-role only', () => {
    const files = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => /_magazine_sponsor_placements\.sql$/.test(f));
    assert.deepEqual(files, ['20261222180927_magazine_sponsor_placements.sql']);
    const sql = read(`supabase/migrations/${files[0]}`);
    assert.match(sql, /ALTER TABLE public\.magazine_sponsor_placements ENABLE ROW LEVEL SECURITY;/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.magazine_sponsor_placements FROM PUBLIC, anon, authenticated, service_role;/);
    const grants = sql.split('\n').filter((l) => /^\s*GRANT\b/.test(l));
    assert.equal(grants.length, 2, 'two grants: the table and the click function, both to the service role');
    for (const g of grants) assert.match(g, /TO service_role;$/, g);
    assert.doesNotMatch(sql, /^\s*CREATE POLICY/m, 'no browser policy');
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_magazine_sponsor_click\(uuid\) FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.fn_magazine_sponsor_click\(uuid\) TO service_role;/);
    assert.match(sql, /WHERE status <> 'withdrawn'/, 'one live sponsor per issue and slot');
    assert.match(sql, /target_url ~ '\^https:\/\//, 'the database refuses a non-https link too');
    assert.match(sql, /status <> 'approved' OR \(approved_by IS NOT NULL AND approved_at IS NOT NULL\)/);
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = history.files.find((f) => f.installedName === 'magazine_sponsor_placements');
    assert.equal(entry?.installedVersion, '20261222180927');
});

test('LAW 8: the quality gate refuses a sponsor page off its slot, unlabelled, or off the tracked link', () => {
    const m = houseManifest();
    const house = blockingCodes(m);
    const ok = withSponsorPlacements(m, [placement()], { siteOrigin: 'https://smarter.poker', period: PERIOD });
    assert.deepEqual(blockingCodes(ok), house, 'a valid sponsor page adds no blocking problem');

    const clone = () => JSON.parse(JSON.stringify(ok));
    const off = clone();
    off.pages[10].meta = { ...off.pages[10].meta, sponsor: { id: ID_FRONT, name: 'Acme', slot: 'back_cover' } };
    assert.ok(auditSponsorPages(off).some((p) => p.code === 'sponsor_off_slot' && p.pageNumber === 11));

    const direct = clone();
    direct.pages[47].qrUrl = 'https://acme.example/felt';
    assert.ok(auditSponsorPages(direct).some((p) => p.code === 'sponsor_link'));
    const http = clone();
    http.pages[47].ctaUrl = `http://smarter.poker/go/s/${ID_BACK}`;
    assert.ok(auditSponsorPages(http).some((p) => p.code === 'sponsor_link'));

    const unlabelled = clone();
    unlabelled.pages[47].runningHeader = 'Back Cover';
    assert.ok(auditSponsorPages(unlabelled).some((p) => p.code === 'sponsor_label_missing'));
    const nameless = clone();
    nameless.pages[47].meta.sponsor.name = '';
    assert.ok(auditSponsorPages(nameless).some((p) => p.code === 'sponsor_name_missing'));

    const failed = withSponsorPlacements(m, [], { siteOrigin: 'https://smarter.poker', period: PERIOD, readFailed: true });
    assert.ok(blockingCodes(failed).includes('0:sponsor_read_failed'), 'a failed sponsor read holds the issue');
    assert.match(read('src/lib/magazine/magazineQualityGate.mjs'), /for \(const problem of auditSponsorPages\(manifest\)\) block\(/);
});

function compileClient({ sponsorRows = [], sponsorError = null, captured }) {
    return {
        from(table) {
            const chain = {
                select: () => chain,
                eq: () => chain,
                order: () => chain,
                in: () => chain,
                limit: async () => {
                    if (table === 'magazine_sponsor_placements') return { data: sponsorError ? null : sponsorRows, error: sponsorError };
                    if (table === 'magazine_issues') return { data: [{ id: 'issue-1', issue_number: 3, issue_period: PERIOD, status: 'review' }], error: null };
                    return { data: [], error: null };
                },
                update: (payload) => {
                    captured.payload = payload;
                    return { eq: () => ({ select: () => ({ limit: async () => ({ data: [payload], error: null }) }) }) };
                },
            };
            return chain;
        },
    };
}

test('LAW 9: the compile prints approved placements before the gate, and holds the issue when the read fails', async () => {
    const src = read('src/lib/magazine/magazineCompiler.mjs');
    const at = (s) => src.indexOf(s);
    assert.ok(at('await loadApprovedSponsorPlacements(client, period)') > 0);
    assert.ok(at('const builtManifest = withSponsorPlacements(unsponsoredManifest') > 0);
    assert.ok(at('const builtManifest = withSponsorPlacements(unsponsoredManifest') < at('runMagazineQualityGate(builtManifest'), 'sponsors print before the gate runs');
    assert.ok(at('isEditoriallyLockedIssue(existingIssue)') < at('await loadApprovedSponsorPlacements'), 'a locked issue is never touched');

    const captured = {};
    const res = await compileMonthlyMagazineIssue(
        compileClient({ sponsorRows: [placement(), placement({ id: ID_FRONT, slot: 'inside_front', status: 'draft' })], captured }),
        { issuePeriod: PERIOD }
    );
    const pages = captured.payload.manifest_json.pages;
    assert.equal(pages.length, 48);
    assert.equal(pages[47].meta.sponsor.id, ID_BACK);
    assert.equal(pages[1].meta.sponsor, undefined, 'the draft for p. 2 did not print');
    assert.ok(!res.qualityGate.blocking.some((b) => /^sponsor_/.test(b.code)));

    const failedCapture = {};
    const failed = await compileMonthlyMagazineIssue(compileClient({ sponsorError: { message: 'relation missing' }, captured: failedCapture }), { issuePeriod: PERIOD });
    assert.equal(failed.manifest.meta.sponsors.readFailed, true);
    assert.ok(failed.qualityGate.blocking.some((b) => b.code === 'sponsor_read_failed'));
    await assert.rejects(() => loadApprovedSponsorPlacements(compileClient({ sponsorError: { message: 'x' }, captured: {} }), PERIOD));
});

test('LAW 10: sponsor changes need a signed-in admin; approval records who and when', () => {
    const api = read('pages/api/news/magazine-sponsors.js');
    assert.match(api, /const auth = await authorizeRoomAdmin\(req, sb\);\s*if \(!auth\) return res\.status\(401\)/);
    assert.match(api, /if \(auth\.kind !== 'admin' \|\| !isSponsorUuid\(auth\.userId\)\) \{\s*return res\.status\(403\)/);
    const approve = api.slice(api.indexOf("if (body.action === 'approve')"));
    assert.match(approve, /row\.status !== 'draft'/);
    assert.match(approve, /validateSponsorPlacement\(row\)/);
    assert.match(approve, /status: 'approved', approved_by: auth\.userId, approved_at: new Date\(\)\.toISOString\(\)/);
    assert.match(approve, /\.eq\('status', 'draft'\)/);
    assert.match(api, /buildSponsorDraftRow\(body\)/, 'create saves only the sponsor fields, as a draft');
    assert.doesNotMatch(api, /resend|sendEmail|fetch\(/i, 'the admin route sends nothing');
});

test('LAW 11: the renderer and the PDF label a sold page; our own pages render as before', () => {
    const r = read('src/components/magazine/MagazineSpreadRenderer.js');
    assert.match(r, /\{sponsor \? \(\s*<div className="spm-ad__label">\{`Advertisement • Sponsored By \$\{sponsor\.name\}`\}<\/div>\s*\) : \(\s*<div className="spm-ad__label">Advertisement<\/div>\s*\)\}/);
    // The house branch of the ad header is the original markup.
    assert.match(
        r,
        /<MagImg src=\{LOGO_LIGHT\} alt=\{MAGAZINE_MASTHEAD\} className="spm-ad__logo" mode=\{mode\} \/>\s*<span className="spm-ad__badge">\{badge\}<\/span>/
    );
    const back = r.slice(r.indexOf('function BackCoverLayout'), r.indexOf('const DARK_KINDS'));
    assert.match(back, /\{sponsor \? <div className="spm-ad__label spm-back__adlabel">\{`Advertisement • Sponsored By \$\{sponsor\.name\}`\}<\/div> : null\}/);
    assert.match(back, /<MagImg src=\{WORDMARK\} alt=\{MAGAZINE_MASTHEAD\} className="spm-back__wordmark" mode=\{mode\} \/>/);
    assert.match(r, /internal\.startsWith\('\/go\/s\/'\)[\s\S]{0,300}rel="sponsored noopener"/, 'a sponsor link is a full page load');
    const css = read('src/components/magazine/magazine-print.css');
    const sponsorCss = css.slice(css.indexOf('.spm-ad__sponsor {'), css.indexOf('.spm-ad__responsible {'));
    assert.ok(sponsorCss.length > 0);
    assert.doesNotMatch(sponsorCss, /yellow|gold|amber|purple|pink|#ff[cd]|#f[0-9a-f]{2}0[0-9a-f]{2}/i, 'no banned colours');

    const pdf = read('src/lib/magazine/magazinePdfBuilder.mjs');
    assert.match(pdf, /const sectionLabel = sponsorName\s*\? 'Advertisement'/);
    assert.match(pdf, /`SPONSORED BY \$\{sponsorName\.toUpperCase\(\)\}`/);
    assert.match(pdf, /`ADVERTISEMENT \| SPONSORED BY \$\{sponsorName\.toUpperCase\(\)\}`/);
    assert.match(pdf, /kind === 'back_cover' && pdfSponsorName\(page\)[\s\S]{0,300}renderSponsoredBackCoverPdfPage/);
    assert.match(pdf, /\} else if \(kind === 'back_cover'\) \{\s*renderBackCoverPdfPage\(doc, page, normalized\);/, 'an unsold back cover prints as before');
});

test('LAW 12: the sponsor laws run in CI', () => {
    const ci = read('.github/workflows/build-safety-gate.yml');
    const step = ci.slice(ci.indexOf('- name: Magazine Autopilot Laws'));
    assert.match(step.split('\n').slice(0, 3).join('\n'), /__tests__\/magazine-sponsors\.law\.test\.mjs/);
});
