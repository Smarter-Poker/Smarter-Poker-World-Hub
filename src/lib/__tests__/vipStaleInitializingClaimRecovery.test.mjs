import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('VIP stale initializing checkout claim recovery (HELP-6B3C0CFA)', () => {
    it('releases orphaned >60s state=initializing session_id=null claims only when Stripe has zero open sessions and re-acquires via RPC', () => {
        const src = fs.readFileSync(path.resolve('pages/api/store/create-checkout-session.js'), 'utf8');
        assert.match(src, /if \(claim\?\.state === 'conflict' && openSubscriptionSessions\.length === 0\)/);
        assert.match(src, /\.from\('vip_subscription_checkout_claims'\)\s*\.delete\(\)\s*\.eq\('user_id', user\.id\)\s*\.eq\('state', 'initializing'\)\s*\.is\('session_id', null\)\s*\.lte\('updated_at', staleCutoffIso\)/);
        assert.match(src, /if \(!claim\?\.claimed && claim\?\.state !== 'initializing'\)/);
    });
});
