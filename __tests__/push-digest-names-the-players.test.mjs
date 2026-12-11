/**
 * A DIGEST OF INVITE JOINS NAMES THE PLAYERS (Dan, 2026-12-11).
 *
 * On 2026-12-11 an agent got one push for twelve invite joins: title
 * "12 new notifications", body "Latest: dudewhasup Joined KINGS CLUB From Your
 * Invite...". It named one player of twelve. The digest now says who joined.
 * The rows below are the production rows' own text.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DIGEST_THRESHOLD, composeDigest, composeInviteJoinDigest, digestGroupKey, parseInviteJoinBody,
} from '../src/lib/push/push-digest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AGENT = '47965354-0e56-43ef-931c-ddaab82af765';
const names = ['dudewhasup', 'raidernation11', 'elzevach', 'iTzLiNg0', 'markymark', '168Johnny',
    'Stacktheif1', 'Kurt678', 'MARKEDSAFE', 'Bobby705', 'therake', 'fiftymill'];
const row = (name, i, extra = {}) => ({
    id: `id-${i}`,
    recipient_user_id: AGENT,
    event: 'club_invite_joined',
    title: 'Your Invite Joined The Club',
    body: `${name} Joined KINGS CLUB From Your Invite. Joined On Dec 3, 2026 10:35 AM Central (Delayed Notification).`,
    created_at: new Date(Date.UTC(2026, 11, 11, 4, 24, 59 - i)).toISOString(),
    ...extra,
});

test('the twelve-join burst names the two newest players and counts the rest', () => {
    const rows = names.map((n, i) => row(n, i)).reverse();
    const d = composeDigest(rows, 'players from your invite');
    assert.equal(d.title, '12 Players Joined From Your Invite');
    assert.equal(d.body, 'dudewhasup, raidernation11 And 10 More Joined KINGS CLUB.');
    assert.equal(d.tag, `digest:club_invite_joined:joined:${AGENT}`);
});

test('copy carries no em dash and stays inside the push budget', () => {
    const long = 'x'.repeat(80);
    const rows = [row(long, 0), row(long + 'y', 1), row('z'.repeat(60), 2)].map((r) => ({
        ...r, body: r.body.replace('KINGS CLUB', 'C'.repeat(90)),
    }));
    const d = composeInviteJoinDigest(rows);
    assert.ok(d.body.length <= 160, d.body);
    for (const s of [d.title, d.body]) assert.ok(!s.includes('—'), s);
    assert.match(d.body, /And 1 More Joined/);
});

test('requests to join are digested apart from joins and say so', () => {
    const req = (n, i) => row(n, i, {
        title: 'Your Invite Requested To Join',
        body: `${n} Requested To Join KINGS CLUB From Your Invite.`,
    });
    assert.notEqual(digestGroupKey(row('a', 0)), digestGroupKey(req('b', 1)));
    const d = composeInviteJoinDigest([req('a', 0), req('b', 1), req('c', 2)]);
    assert.equal(d.title, '3 Players Requested To Join');
    assert.equal(d.body, 'a, b And 1 More Requested To Join KINGS CLUB.');
});

test('several clubs are counted, duplicates named once, and unparseable rows still counted', () => {
    const rows = [
        row('A', 0),
        row('B', 1, { body: 'B Joined QUEENS From Your Invite.' }),
        row('A', 2),
        row('?', 3, { body: 'something else' }),
    ];
    const d = composeInviteJoinDigest(rows);
    assert.equal(d.body, 'A, B And 2 More Joined KINGS CLUB And 1 Other Club.');
    assert.equal(composeInviteJoinDigest([row('A', 0), row('B', 1)]).body, 'A And B Joined KINGS CLUB.');
});

test('names with spaces survive and other events keep the counted copy', () => {
    assert.deepEqual(parseInviteJoinBody('Big Slick Joined The Nuts Club From Your Invite.'),
        { name: 'Big Slick', club: 'The Nuts Club', action: 'joined' });
    const msgs = [0, 1, 2].map((i) => ({ id: `${i}`, recipient_user_id: AGENT, event: 'new_message', body: `hi ${i}`, created_at: `2026-12-11T00:00:0${i}Z` }));
    const d = composeDigest(msgs, 'messages');
    assert.equal(d.title, '3 new messages');
    assert.equal(d.body, 'Latest: hi 2');
    assert.equal(d.tag, `digest:new_message:${AGENT}`);
    assert.equal(digestGroupKey(msgs[0]), `${AGENT}|new_message`);
    assert.equal(DIGEST_THRESHOLD, 3);
});

test('the dispatcher builds its digest from this module, not a local copy', () => {
    const src = fs.readFileSync(path.join(ROOT, 'pages/api/cron/push-dispatch.js'), 'utf8');
    assert.match(src, /from '\.\.\/\.\.\/\.\.\/src\/lib\/push\/push-digest\.mjs'/);
    assert.match(src, /composeDigest\(group, label\)/);
    assert.match(src, /const key = digestGroupKey\(row\)/);
    assert.doesNotMatch(src, /`Latest: \$\{/);
});
