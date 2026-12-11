import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { joinNoticeStatus, joinDecisionToast } from '../src/lib/notifications/joinNoticeView.mjs';

test('join notice wording matches Club Arena and carries no em dash', () => {
    const base = { requested: true, state: 'pending', canReview: true };
    const texts = [
        joinNoticeStatus(base), joinNoticeStatus({ ...base, canReview: false }),
        joinNoticeStatus({ ...base, state: 'active' }), joinNoticeStatus({ ...base, state: 'none' }),
        joinNoticeStatus({ ...base, state: 'unknown' }),
    ].map((s) => s.text);
    assert.deepEqual(texts, ['Waiting For Your Review', 'Waiting For A Club Admin', 'Approved', 'Request Closed', 'Status Unavailable']);
    assert.equal(joinNoticeStatus({ requested: false, state: 'active' }), null);
    assert.deepEqual(joinDecisionToast('already_approved'), { kind: 'info', message: 'Already Approved' });
    assert.deepEqual(joinDecisionToast('approved'), { kind: 'success', message: 'Player Approved' });
    for (const t of texts) assert.ok(!t.includes('—'));
});

test('the hub feed renders join actions that decide only through the decision route', () => {
    const feed = fs.readFileSync(new URL('../src/components/notifications/HubNotificationsFeed.jsx', import.meta.url), 'utf8');
    assert.match(feed, /\{n\.joinNotice && \(/);
    const actions = fs.readFileSync(new URL('../src/components/notifications/JoinNoticeActions.jsx', import.meta.url), 'utf8');
    assert.match(actions, /'\/api\/club-arena\/join-request-decision'/);
    assert.match(actions, /Authorization: `Bearer \$\{token\}`/);
    assert.doesNotMatch(actions, /send-message|fn_send_message|supabase\.rpc/);
    assert.doesNotMatch(actions, /—/);
});
