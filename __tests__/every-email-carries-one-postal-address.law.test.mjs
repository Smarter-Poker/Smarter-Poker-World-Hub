/**
 * LAW: EVERY EMAIL CARRIES ONE POSTAL ADDRESS (Dan, 2026-12-24).
 *
 * On Dec 24 the offer reminders started printing PO Box 1635, 9249 Cicero while
 * every other email printed PO Box 1905, 9624 Cicero. The address was typed by
 * hand in each file and nothing compared them. Dan: 1905, 9624 is correct.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { POSTAL_ADDRESS } from '../src/lib/email/postalAddress.mjs';
import { marketingFooter } from '../src/lib/email/marketingFooter.mjs';

test('the address is the one Dan confirmed', () => {
    assert.equal(POSTAL_ADDRESS, 'PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453');
});

test('the shared email footer prints it', () => {
    const footer = marketingFooter('00000000-0000-0000-0000-000000000000', {});
    for (const part of [footer.text, footer.html]) assert.ok(part.includes(`Smarter.Poker, ${POSTAL_ADDRESS}`));
});

test('no other Cicero address is written anywhere in the site', () => {
    const lines = execFileSync('git', ['grep', '-nE', '[0-9]+ Cicero', '--', 'src', 'pages'], { encoding: 'utf8' }).trim().split('\n');
    assert.ok(lines.length > 0);
    assert.deepEqual(lines.filter((line) => !line.includes('PO Box 1905, 9624 Cicero')), []);
});
