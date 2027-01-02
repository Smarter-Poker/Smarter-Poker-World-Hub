/**
 * MAG LAW: December 2026 Is Issue #1 (2027-01-01)
 *
 * The public post called December's magazine Issue #1 while the site said #2,
 * because November's preview holds number 1 in the database. Readers now see a
 * number that comes from the month; the database number only orders the issues.
 *
 *   1. November 2026 is the Preview Issue, December is #1, January is #2, and so on.
 *   2. Everything a build writes, and every email, feed and share card, says that number.
 *   3. The share card, which cannot load the schema on the edge, agrees with it.
 *   4. No page or builder prints the database number again.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { magazineIssueLabel, magazineIssueNumberFor, magazineIssueNumberText } = await import('../src/lib/magazine/magazineSchema.mjs');

test('NUMBER 1: the month decides the number a reader sees', () => {
    for (const [period, label, text] of [
        ['2026-11', 'Preview Issue', 'Preview'],
        ['2026-12', 'Issue #1', '1'],
        ['2027-01', 'Issue #2', '2'],
        ['2027-12', 'Issue #13', '13'],
        ['2028-01', 'Issue #14', '14'],
    ]) {
        assert.equal(magazineIssueLabel(period), label);
        assert.equal(magazineIssueNumberText(period), text);
        assert.equal(magazineIssueLabel({ issuePeriod: period, issueNumber: 99 }), label, 'a manifest');
        assert.equal(magazineIssueLabel({ issue_period: period, issue_number: 99 }), label, 'a database row');
    }
    assert.equal(magazineIssueLabel('2026-12', 'No. '), 'No. 1');
    assert.equal(magazineIssueLabel('2026-11', 'No. '), 'Preview Issue');
    for (const bad of ['', null, undefined, 'latest', '2026-13', {}]) {
        assert.equal(magazineIssueNumberFor(bad), null);
        assert.equal(magazineIssueLabel(bad), 'Monthly Issue');
    }
});

test('NUMBER 2: a rebuild, the email and the feed all say it', async () => {
    const { buildMagazineManifestFromVault } = await import('../src/lib/magazine/magazineCompiler.mjs');
    const { renderMonthlyMagazineCoverEmail } = await import('../src/lib/magazine/magazineEmailRenderer.mjs');
    const { buildMagazineRssXml } = await import('../src/lib/magazine/magazineRssBuilder.mjs');
    for (const [n, period, title, never] of [
        [1, '2026-11', 'Smarter.Poker Magazine - Preview Issue (November 2026)', /Issue #?\d/],
        [2, '2026-12', 'Smarter.Poker Magazine - Issue #1 (December 2026)', /Issue #?2\b/],
        [3, '2027-01', 'Smarter.Poker Magazine - Issue #2 (January 2027)', /Issue #?3\b/],
    ]) {
        const manifest = buildMagazineManifestFromVault({ issueNumber: n, volumeNumber: 1, issuePeriod: period, vaultItems: [] });
        assert.equal(manifest.title, title);
        assert.equal(manifest.issueNumber, n, 'the database number still orders the issues');
        assert.doesNotMatch(JSON.stringify(manifest), never);
        const email = renderMonthlyMagazineCoverEmail({ manifest, issue: { issue_period: period, issue_number: n } });
        assert.doesNotMatch(`${email.subject} ${email.html} ${email.text}`, never);
        assert.ok(email.subject.includes(magazineIssueLabel(period)));
        const feed = buildMagazineRssXml([{ issue_period: period, issue_number: n, slug: period, status: 'published', published_at: '2027-01-01T15:00:00Z' }]);
        assert.ok(feed.includes(`${magazineIssueLabel(period)} (`), feed);
    }
});

test('NUMBER 3: the share card names the issue the same way, whatever number an old link carries', () => {
    const src = read('pages/api/og/magazine-card.js');
    const body = src.match(/export function issueLabelForPeriod\([\s\S]*?\n\}/)[0].replace('export ', '');
    const cardLabel = new Function(`${body}\nreturn issueLabelForPeriod;`)();
    for (let y = 2026; y < 2030; y += 1)
        for (let m = 1; m <= 12; m += 1) {
            const period = `${y}-${String(m).padStart(2, '0')}`;
            assert.equal(cardLabel(period), magazineIssueLabel(period), period);
        }
    assert.equal(cardLabel('latest'), magazineIssueLabel('latest'));
    assert.doesNotMatch(src, /searchParams\.get\('issueNum'\)/);
});

test('NUMBER 4: no page or builder prints the database number', () => {
    const files = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
            const rel = `${dir}/${e.name}`;
            if (e.isDirectory()) walk(rel);
            else if (/\.m?jsx?$/.test(e.name)) files.push(rel);
        }
    };
    ['src/lib/magazine', 'src/components/magazine', 'src/components/news', 'pages/hub/magazine'].forEach(walk);
    files.push('pages/api/news/magazine.js', 'pages/api/news/magazine-pdf.js', 'pages/api/og/magazine-card.js', 'pages/admin/newsletter.js');
    assert.ok(files.length > 20);
    for (const f of files) {
        const src = read(f);
        assert.doesNotMatch(src, /(?:Issue|ISSUE|No\.|NO\.)\s*#?\s*\$?\{[^}]*(?:issueNumber|issue_number|issueNum\b)/, f);
        assert.doesNotMatch(src, /issueNumber: String\(/, f);
    }
});
