/**
 * The Club Commander email relay and the weekly owner report trigger.
 * Commander has no email key; it hands messages here with a relay ticket.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { mintRelayTicket, verifyRelayTicket, RELAY_PURPOSE_EMAIL, RELAY_PURPOSE_WEEKLY_REPORT } from '../src/lib/relayTicket.js';
import handler, { parseRelayMessage } from '../pages/api/internal/commander-email.js';
import { isWeeklyReportDay, triggerCommanderWeeklyReport } from '../src/lib/commanderWeeklyReport.mjs';

function mockRes() {
    return {
        statusCode: 200, headers: {}, body: null,
        setHeader(k, v) { this.headers[k] = v; },
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
    };
}

test('relay ticket: one vector, pinned in both repos', () => {
    const digest = crypto.createHash('sha256').update('{"a":1}').digest('hex');
    const expected = crypto.createHmac('sha256', 'test-secret').update(`commander-email|1800000000000|${digest}`).digest('hex');
    assert.equal(mintRelayTicket('test-secret', RELAY_PURPOSE_EMAIL, '{"a":1}', 1800000000000), `r1.1800000000000.${expected}`);
});

test('relay ticket: a changed body, another purpose or an old ticket is refused', () => {
    const now = 1800000000000;
    const t = mintRelayTicket('s', RELAY_PURPOSE_EMAIL, 'body', now);
    assert.equal(verifyRelayTicket(t, 's', RELAY_PURPOSE_EMAIL, 'body', now).ok, true);
    assert.equal(verifyRelayTicket(t, 's', RELAY_PURPOSE_EMAIL, 'tampered', now).ok, false);
    assert.equal(verifyRelayTicket(t, 's', RELAY_PURPOSE_WEEKLY_REPORT, 'body', now).ok, false);
    assert.equal(verifyRelayTicket(t, 's', RELAY_PURPOSE_EMAIL, 'body', now + 6 * 60 * 1000).reason, 'expired');
});

test('the Commander copy of the ticket file is the same code', () => {
    const src = fs.readFileSync(new URL('../src/lib/relayTicket.js', import.meta.url), 'utf8');
    assert.match(src, /`\$\{purpose\}\|\$\{ts\}\|\$\{relayBodyDigest\(body\)\}`/);
    assert.match(src, /r1\\\.\(\\d\{1,16\}\)/);
});

test('relay route: no ticket, a bad ticket and a tampered body are all 401', async () => {
    process.env.SUPABASE_JWT_SECRET = 'unit-secret';
    const payload = JSON.stringify({ to: ['a@b.co'], subject: 's', html: '<p>h</p>' });
    for (const headers of [{}, { 'x-relay-ticket': 'garbage' }, { 'x-relay-ticket': mintRelayTicket('unit-secret', RELAY_PURPOSE_EMAIL, payload + ' ') }]) {
        const res = mockRes();
        await handler({ method: 'POST', headers, body: { payload } }, res);
        assert.equal(res.statusCode, 401);
    }
    const get = mockRes();
    await handler({ method: 'GET', headers: {}, body: {} }, get);
    assert.equal(get.statusCode, 405);
});

test('relay route: a signed but invalid message is a 400, never a send', async () => {
    process.env.SUPABASE_JWT_SECRET = 'unit-secret';
    const payload = JSON.stringify({ to: ['not-an-email'], subject: 's', html: 'h' });
    const res = mockRes();
    await handler({ method: 'POST', headers: { 'x-relay-ticket': mintRelayTicket('unit-secret', RELAY_PURPOSE_EMAIL, payload) }, body: { payload } }, res);
    assert.equal(res.statusCode, 400);
});

test('relay message rules', () => {
    assert.equal(parseRelayMessage('nope').error, 'Bad Payload');
    assert.equal(parseRelayMessage(JSON.stringify({ to: [], subject: 's', html: 'h' })).error, 'No Valid Recipient');
    assert.equal(parseRelayMessage(JSON.stringify({ to: Array.from({ length: 21 }, (_, i) => `u${i}@x.co`), subject: 's', html: 'h' })).error, 'Too Many Recipients');
    assert.equal(parseRelayMessage(JSON.stringify({ to: ['a@b.co'], subject: '', html: 'h' })).error, 'Subject And Body Required');
    const ok = parseRelayMessage(JSON.stringify({ to: ['a@b.co'], subject: 'Hi\r\nBcc: x@y.z', html: '<p>h</p>', fromName: 'Aces "Room" <x>' }));
    assert.equal(ok.message.subject, 'Hi Bcc: x@y.z');
    assert.equal(ok.message.from, 'Aces Room x <commander@smarter.poker>');
});

test('weekly report: Monday and Tuesday only', () => {
    assert.equal(isWeeklyReportDay('2026-12-07'), true);
    assert.equal(isWeeklyReportDay('2026-12-08'), true);
    assert.equal(isWeeklyReportDay('2026-12-09'), false);
    assert.equal(isWeeklyReportDay('2026-12-06'), false);
    assert.equal(isWeeklyReportDay('junk'), false);
});

test('weekly report: the trigger signs its body and never throws', async () => {
    let seen = null;
    const out = await triggerCommanderWeeklyReport({
        env: { SUPABASE_JWT_SECRET: 'sec' },
        fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ ok: true, rooms: 2, sent: 1, results: [{ venue_id: 5, sent: 1 }] }) }; },
    });
    assert.deepEqual(out, { ok: true, status: 200, rooms: 2, sent: 1, results: [{ venue_id: 5, sent: 1, skipped: null }] });
    const body = JSON.parse(seen.init.body);
    assert.equal(verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'sec', RELAY_PURPOSE_WEEKLY_REPORT, body.payload).ok, true);
    const down = await triggerCommanderWeeklyReport({ env: { SUPABASE_JWT_SECRET: 'sec' }, fetchImpl: async () => { throw new Error('down'); } });
    assert.equal(down.ok, false);
    assert.equal((await triggerCommanderWeeklyReport({ env: {} })).ok, false);
});

test('the digest only triggers the weekly report on its automatic run', () => {
    const src = fs.readFileSync(new URL('../pages/api/cron/daily-digest.js', import.meta.url), 'utf8');
    assert.match(src, /if \(!manualDay && isWeeklyReportDay\(now\.date\)\)/);
});

test('export purge: the trigger signs its body for its own purpose and never throws', async () => {
    const { triggerCommanderExportPurge } = await import('../src/lib/commanderExportPurge.mjs');
    const { RELAY_PURPOSE_EXPORT_PURGE } = await import('../src/lib/relayTicket.js');
    assert.equal(RELAY_PURPOSE_EXPORT_PURGE, 'commander-export-purge');
    let seen = null;
    const out = await triggerCommanderExportPurge({
        env: { SUPABASE_JWT_SECRET: 'sec' },
        fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ ok: true, purged: 3, failed: 0, checked: 3 }) }; },
    });
    assert.deepEqual(out, { ok: true, status: 200, purged: 3, failed: 0, checked: 3 });
    assert.equal(seen.url, 'https://commander.smarter.poker/api/internal/purge-expired-export-files');
    const body = JSON.parse(seen.init.body);
    assert.equal(verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'sec', RELAY_PURPOSE_EXPORT_PURGE, body.payload).ok, true);
    assert.equal(verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'sec', RELAY_PURPOSE_WEEKLY_REPORT, body.payload).ok, false);
    const refused = await triggerCommanderExportPurge({ env: { SUPABASE_JWT_SECRET: 'sec' }, fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ ok: false, error: 'Unauthorized' }) }) });
    assert.equal(refused.ok, false);
    assert.equal(refused.error, 'Unauthorized');
    const down = await triggerCommanderExportPurge({ env: { SUPABASE_JWT_SECRET: 'sec' }, fetchImpl: async () => { throw new Error('down'); } });
    assert.equal(down.ok, false);
    assert.equal((await triggerCommanderExportPurge({ env: {} })).ok, false);
});

test('the digest asks Commander to purge expired exports only on its automatic run', () => {
    const src = fs.readFileSync(new URL('../pages/api/cron/daily-digest.js', import.meta.url), 'utf8');
    assert.match(src, /if \(!manualDay\) \{\n\s+commanderExportPurge = await triggerCommanderExportPurge\(\)/);
});
