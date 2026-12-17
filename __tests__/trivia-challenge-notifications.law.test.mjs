/**
 * A Trivia 1v1 challenge reaches the other player even when their page is
 * closed (ledger 186, 2026-12-17): a targeted challenge or rematch notifies the
 * challenged player, and an acceptance notifies the challenger that their clock
 * started. One helper builds every message, so the notification never differs
 * by who the other player is.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const helper = read('src/lib/trivia/challengeNotifications.mjs');
const route = read('pages/api/trivia/challenges.js');
const prefs = read('src/lib/push/push-prefs.js');

// The message builders are pure; load them without the notify() dependency.
const pure = await import(`data:text/javascript,${encodeURIComponent(
    helper.replace(/^import \{ notify \} from '\.\.\/notify\.js';$/m, 'const notify = async () => ({ ok: true });'),
)}`);

test('a challenged player is told who, how much and for how long', () => {
    const m = pure.challengeReceivedMessage({ challengerName: '  Ace   High ', stake: 25, code: 'AB12CD34', expiresMinutes: 30 });
    assert.equal(m.type, 'trivia_challenge_received');
    assert.equal(m.body, 'Ace High Challenged You To A 25 Diamond Trivia 1v1. It Expires In 30 Minutes.');
    assert.equal(m.url, '/hub/trivia/pvp?challenge=AB12CD34&stake=25');
});

test('a challenger is told the challenge was accepted and the clock started', () => {
    const m = pure.challengeAcceptedMessage({ accepterName: 'River Rat', stake: 10, code: 'AB12CD34',
        matchId: '11111111-2222-4333-8444-555555555555' });
    assert.equal(m.type, 'trivia_challenge_accepted');
    assert.match(m.body, /^River Rat Accepted Your 10 Diamond Trivia 1v1\. Your 30 Minute Clock Has Started\.$/);
    assert.match(m.url, /&match=11111111-2222-4333-8444-555555555555$/);
});

test('the message depends only on the name, stake and code, never on who the player is', () => {
    assert.doesNotMatch(helper.replace(/\/\*\*[\s\S]*?\*\//g, ''), /is_horse|isHorse|horse/i);
    const args = { challengerName: 'Same Name', stake: 50, code: 'ZZ99YY88', expiresMinutes: 30 };
    assert.deepEqual(pure.challengeReceivedMessage(args), pure.challengeReceivedMessage({ ...args }));
});

test('every create, rematch and accept path sends through the helper and never throws', () => {
    assert.equal((route.match(/await notifyTriviaChallengeReceived\(client,/g) || []).length, 2, 'create and rematch');
    assert.match(route, /if \(action === 'accept' && publicData\.replayed !== true && challengerId && challengerId !== user\.id\) \{\s*await notifyTriviaChallengeAccepted\(client,/);
    assert.match(helper, /async function send[\s\S]*?try \{[\s\S]*?\} catch \(err\) \{\s*return \{ ok: false/);
});

test('the notifications have their own preference toggle', () => {
    assert.match(prefs, /\{ key: 'trivia_challenges', group: 'Poker and Clubs', label: 'Trivia Challenges'/);
    assert.match(prefs, /trivia_challenge_received: 'trivia_challenges',/);
    assert.match(prefs, /trivia_challenge_accepted: 'trivia_challenges',/);
});
