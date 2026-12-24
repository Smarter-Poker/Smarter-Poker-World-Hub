/**
 * Owner, 2026-12-24, on a Help Ticket message that showed
 * "Open Ticket Queue: https://smarter.poker/horses?tab=players":
 *
 *   "no link anywhere inside of smarter.poker should ever say horses ... If this
 *    is for the admin page, change horses to Admin, and full links should never
 *    be shown like this in messenger, it should be displayed as a short link."
 *
 * Why it broke: the staff console was published at /horses from the day it was
 * built, the database function that writes the Help Ticket message
 * (fn_route_bug_report_to_owner) carried that address, and Messenger printed
 * every web address in full. The function was changed by migration
 * 20261224160508_the_ticket_queue_link_says_admin.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shortLinkLabel, SHORT_LINK_MAX_LENGTH } from '../src/lib/messenger/shortLinkLabel.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function sourceFiles(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, entry.name);
        if (entry.isDirectory()) sourceFiles(rel, out);
        else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(entry.name)) out.push(rel);
    }
    return out;
}

test('no page is published under /horses, and the old address redirects to /admin', () => {
    assert.equal(fs.existsSync(path.join(ROOT, 'pages/horses')), false, 'pages/horses must not exist');
    for (const page of ['index.js', 'sql-console.js', 'hg-moderation.js', 'hand-reviews.js']) {
        assert.equal(fs.existsSync(path.join(ROOT, 'pages/admin', page)), true, `pages/admin/${page} must exist`);
    }
    assert.match(read('next.config.js'), /\{ source: '\/horses\/:path\*', destination: '\/admin\/:path\*', permanent: true \}/);
});

test('no page, component or library links to a /horses page', () => {
    // An address that starts a string or follows the site name. /api/horses and
    // file paths such as src/lib/horses are not links and are not matched.
    const link = /(?:['"`(\s=]|smarter\.poker)\/horses(?=[?#/'"`\s)]|$)/m;
    const allowed = new Set([
        // The redirect, and the two guards that still refuse the retired address.
        'src/lib/resumeRoute.js',
        'src/components/admin/operatorConsoleRoutes.js',
    ]);
    const offenders = [...sourceFiles('pages'), ...sourceFiles('src')]
        .filter((file) => !allowed.has(file) && link.test(read(file)));
    assert.deepEqual(offenders, []);
});

test('the newest definition of the Help Ticket message points at /admin', () => {
    const dir = 'supabase/migrations';
    const defining = fs.readdirSync(path.join(ROOT, dir)).sort()
        .filter((name) => /^\d{14}_.*\.sql$/.test(name))
        .filter((name) => /Open Ticket Queue: https:\/\/smarter\.poker\//.test(read(path.join(dir, name))));
    assert.ok(defining.length > 0, 'a migration must define the ticket queue link');
    const newest = read(path.join(dir, defining.at(-1)));
    assert.match(newest, /c_new CONSTANT text := 'Open Ticket Queue: https:\/\/smarter\.poker\/admin\?tab=players'/);
});

test('a message link is shown short and still opens the full address', () => {
    assert.equal(shortLinkLabel('https://smarter.poker/admin?tab=players'), 'smarter.poker/admin');
    assert.equal(shortLinkLabel('https://smarter.poker/hub/user/RobertJ63'), 'smarter.poker/hub/user/RobertJ63');
    assert.equal(shortLinkLabel('https://www.example.com/'), 'example.com');
    assert.equal(shortLinkLabel('http://example.com/a#section'), 'example.com/a');
    const long = shortLinkLabel('https://example.com/a/very/long/path/that/keeps/going/and/going?x=1');
    assert.equal(long.length, SHORT_LINK_MAX_LENGTH);
    assert.ok(long.endsWith('...'));
    assert.equal(shortLinkLabel(''), '');
    assert.equal(shortLinkLabel(null), '');
    for (const url of ['https://smarter.poker/admin?tab=players', 'https://example.com/a/very/long/path/that/keeps/going']) {
        assert.equal(/^https?:/.test(shortLinkLabel(url)), false, 'the scheme is never shown');
        assert.equal(shortLinkLabel(url).includes('?'), false, 'the query string is never shown');
    }

    const bubble = read('src/components/messenger/MessageBubble.js');
    const content = bubble.slice(bubble.indexOf('export function MessageContent'), bubble.indexOf('export function AudioMessage'));
    assert.match(content, /href=\{part\}/, 'the link still opens the full address');
    assert.match(content, /\{shortLinkLabel\(part\)\}/, 'the words shown are the short link');
    assert.doesNotMatch(content, />\s*\{part\}\s*<\/a>/, 'the full address is never the link text');
});
