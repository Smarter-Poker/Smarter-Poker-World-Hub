// LAW: EVERY GATE ASKS ONE LIST OF THROWAWAY INBOXES (2026-12-31). Four lists had drifted:
// an address one gate refused to pay, another texted, and mail.tm was in neither reward gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import antiAbuse from '../src/lib/antiAbuse.js';
import list from '../src/lib/disposableEmailDomains.js';
import { isDisposableEmailDomain } from '../src/lib/smsSendGuard.mjs';
import { evaluateCaptureBotSignals } from '../src/lib/growth/pokerLeadEngine.mjs';

const root = new URL('..', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const BAD = ['a@guerrillamailblock.com', 'a@mail.tm', 'a@fakeinbox.com', 'a@burnermail.io', 'A@X.Mailinator.com ', 'a@b.c.yopmail.com', 'a@mailinator.com.'];
const GOOD = ['a@gmail.com', 'a@yahoo.com', 'a@icloud.com', 'a@me.com', 'x1y2@privaterelay.appleid.com', 'a@mozmail.com', 'a@duck.com', 'a@simplelogin.com', 'a@proton.me',
    'a@comcast.net', 'a@notmailinator.com', 'mailinator.com@gmail.com', 'a@tm', '', null, undefined, 'mailinator.com'];

test('the SMS gate and the reward gate give the same answer', () => {
    for (const gate of [antiAbuse.isDisposableEmail, isDisposableEmailDomain, list.isDisposableEmail]) {
        for (const email of BAD) assert.equal(gate(email), true, email);
        for (const email of GOOD) assert.equal(gate(email), false, String(email));
    }
    assert.equal(evaluateCaptureBotSignals({ email: 'a@x.mail.tm' }).reason, 'disposable_email');
    assert.equal(evaluateCaptureBotSignals({ email: 'a@gmail.com' }).ok, true);
});

test('no second list is written anywhere', () => {
    const files = execFileSync('git', ['grep', '-l', '-E', "'(guerrillamailblock\\.com|sharklasers\\.com)'", '--', 'src', 'pages'], { cwd: root, encoding: 'utf8' })
        .split('\n').filter((f) => f && !f.includes('__tests__'));
    assert.deepEqual(files, ['src/lib/disposableEmailDomains.js']);
});

test('a code is refused on the login email, before and outside the check that carries on after an error', () => {
    const src = read('pages/api/sms/send-otp.js');
    const own = src.indexOf('if (isDisposableEmailDomain(authedEmail))');
    assert.ok(own > 0 && own < src.indexOf('.from(\'ca_signup_bonus_reviews\')'));
    assert.match(src.slice(own, own + 420), /return res\.status\(403\)/);
    assert.match(src, /userId: data\.user\.id, email: data\.user\.email/);
});
