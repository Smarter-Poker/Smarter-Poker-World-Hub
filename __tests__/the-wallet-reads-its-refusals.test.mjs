/**
 * Moved from src/components/store/__tests__/DiamondWalletUtils.test.js (2026-12-28).
 * That file needed jest, which is not installed, and tested its own copy of these
 * functions, so it had never run and could not have failed. These are the real ones.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const modal = readFileSync(new URL('../src/components/store/DiamondWalletModal.jsx', import.meta.url), 'utf8');
const real = (name) => {
    const start = modal.indexOf(`\nfunction ${name}(`);
    assert.ok(start > 0, `${name} is gone from DiamondWalletModal.jsx`);
    return new Function(`${modal.slice(start, modal.indexOf('\n}\n', start) + 3)}; return ${name};`)();
};

test('a refused transfer says which limit was met', () => {
    const read = real('parseRateLimitError');
    assert.deepEqual(read('Please wait 30 seconds between transfers'), { type: 'cooldown', seconds: 30 });
    assert.deepEqual(read('Transfer cooldown: 2 minutes remaining'), { type: 'cooldown', seconds: 120 });
    assert.equal(read('Daily transfer limit reached').type, 'daily_limit');
    assert.equal(read('This player has reached the daily receive limit').type, 'daily_limit');
    assert.equal(read('You can only send 200 per day to the same friend').type, 'friend_limit');
    assert.equal(read('Transfer failed'), null);
    assert.equal(read(undefined), null);
});

test('the ledger is grouped by the day a player remembers', () => {
    const group = real('getDateGroup');
    const daysAgo = (days) => {
        const at = new Date();
        at.setHours(12, 0, 0, 0);
        at.setDate(at.getDate() - days);
        return at.toISOString();
    };
    assert.deepEqual([0, 1, 3, 30].map((days) => group(daysAgo(days))), ['Today', 'Yesterday', 'This Week', 'Earlier']);
    assert.equal(group('invalid'), 'Earlier');
});
