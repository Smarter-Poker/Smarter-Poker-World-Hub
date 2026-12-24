import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { marketingFooter, optedOutOfEmail, POSTAL_ADDRESS } from '../src/lib/email/marketingFooter.mjs';
import { verifyWeeklyHandToken } from '../src/lib/retention/weeklyHandBreakdown.mjs';
import { welcomeBackEmail } from '../src/lib/welcomeBack/run.mjs';

const ID = '47965354-0e56-43ef-931c-ddaab82af765';
const env = { CRON_SECRET: 'test-only-secret' };

test('the footer carries the mailing address and a link that names this player only', () => {
    const foot = marketingFooter(ID, env);
    for (const part of [foot.text, foot.html]) assert.ok(part.includes(POSTAL_ADDRESS));
    const token = decodeURIComponent(foot.text.match(/unsubscribe\?t=(\S+)/)[1]);
    assert.equal(verifyWeeklyHandToken(token, env), ID);
});

test('someone who unsubscribed is left alone, and a failed lookup sends nothing', async () => {
    const db = (result) => ({ from: () => ({ select: () => ({ in: async () => result }) }) });
    const out = await optedOutOfEmail(db({ data: [{ user_id: 'a', unsubscribed_at: '2026-12-24' }, { user_id: 'b', unsubscribed_at: null }] }), ['a', 'b']);
    assert.deepEqual([...out], ['a']);
    await assert.rejects(optedOutOfEmail(db({ data: null, error: { message: 'down' } }), ['a']));
});

test('every KINGS CLUB reminder ends with the footer and asks first', () => {
    const src = readFileSync(new URL('../src/lib/acquisition/kingsClubAdOfferPayout.mjs', import.meta.url), 'utf8');
    for (const key of ['kc-ticket-expiry-warn:', 'kc-offer-first-hand-nudge:', 'kc-chips25-dormant-7d:']) {
        const end = src.indexOf('idempotencyKey: `' + key);
        const mail = src.slice(src.lastIndexOf('await sendEmail({', end), end);
        assert.match(mail, /\+ foot\.text,/, key);
        assert.match(mail, /\+ foot\.html,/, key);
    }
    assert.equal((src.match(/optedOut(?:OfEmail\([^)]*\)\))?\.has\(row\.user_id\)/g) || []).length, 3);
});

test('the signup chips email carries the mailing address', () => {
    const mail = welcomeBackEmail({ username: 'Ace', club: 'KINGS CLUB' });
    assert.ok(mail.text.includes(POSTAL_ADDRESS) && mail.html.includes(POSTAL_ADDRESS));
});

test('a long list is asked for in pieces, and nobody in it is missed', async () => {
    const asked = [];
    const db = { from: () => ({ select: () => ({ in: async (_c, ids) => { asked.push(ids.length); return { data: ids.map((id) => ({ user_id: id, unsubscribed_at: id === 'p249' ? '2026-12-24' : null })) }; } }) }) };
    const out = await optedOutOfEmail(db, Array.from({ length: 250 }, (_, i) => `p${i}`));
    assert.deepEqual(asked, [100, 100, 50]);
    assert.deepEqual([...out], ['p249']);
});
