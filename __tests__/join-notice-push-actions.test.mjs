/**
 * A REQUEST-TO-JOIN PUSH CARRIES APPROVE / DENY THAT ONLY OPEN THE APPLICANTS
 * PAGE (Dan, 2026-12-11). Both service workers route an action to its own
 * same-origin page and nothing else; the page asks and decides under the
 * operator's own session.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinRequestPushActions, applicantsReviewUrl } from '../src/lib/push/push-actions.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const PLAYER = '3c13fd58-f130-4ebe-9c70-880da3541835';

test('a single request-to-join push carries Approve and Deny that open the Applicants page', () => {
    const row = {
        event: 'club_invite_joined', title: 'Your Invite Requested To Join',
        url: `/hub/club-arena/clubs/${CLUB}`, tag: `club_invite_joined:${PLAYER}`,
    };
    const a = joinRequestPushActions(row);
    assert.deepEqual(a.actions.map((x) => x.action), ['approve', 'deny']);
    assert.equal(a.actionUrls.approve, applicantsReviewUrl(CLUB, PLAYER, 'approve'));
    assert.equal(a.actionUrls.deny, `/hub/club-arena/clubs/${CLUB}/applicants?review=${PLAYER}&decision=deny`);
    assert.equal(joinRequestPushActions({ ...row, title: 'Your Invite Joined The Club' }), null);
    assert.equal(joinRequestPushActions({ ...row, tag: `digest:club_invite_joined:requested:${PLAYER}` }), null);
    const dispatch = fs.readFileSync(path.join(ROOT, 'pages/api/cron/push-dispatch.js'), 'utf8');
    assert.match(dispatch, /payload\.data\.actionUrls = joinActions\.actionUrls/);
});

for (const worker of ['worker/index.js', 'public/push/sw.js']) {
    test(`${worker} opens an action's own same-origin page and nothing else`, () => {
        const src = fs.readFileSync(path.join(ROOT, worker), 'utf8');
        const start = src.indexOf('function pickActionUrls');
        const end = src.indexOf('\n}', start) + 2;
        assert.ok(start > -1, 'pickActionUrls missing');
        const pick = new Function(`${src.slice(start, end)}; return pickActionUrls;`)();
        assert.deepEqual(pick({ approve: '/hub/a?x=1', deny: 'https://evil.example/', other: '/x' }), { approve: '/hub/a?x=1' });
        assert.equal(pick({ approve: '//evil.example' }), null);
        assert.equal(pick(null), null);
        assert.match(src, /actionUrls: pickActionUrls\(details\.actionUrls \?\? data\.actionUrls\)/);
        assert.match(src, /const actionUrl = event\.action && actionUrls \? actionUrls\[event\.action\] : null;/);
    });
}
