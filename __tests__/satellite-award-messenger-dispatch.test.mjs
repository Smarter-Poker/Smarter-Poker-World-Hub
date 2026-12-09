import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dispatchSatelliteAwardMessages } from '../src/lib/push/satellite-award-messages.mjs';

function client(result) {
    return { rpc(name) {
        assert.equal(name, 'fn_ca_dispatch_satellite_award_messages');
        return { async abortSignal(signal) {
            assert.ok(signal instanceof AbortSignal);
            if (result instanceof Error) throw result;
            return result;
        } };
    } };
}

test('a delivery tick reports committed sends, blocked users and retained retries', async () => {
    const data = { sent: 3, skipped: 1, deferred: 2 };
    assert.deepEqual(await dispatchSatelliteAwardMessages(client({ data })), data);
});

test('a database failure leaves the existing phone dispatcher able to proceed', async () => {
    for (const result of [{ error: { message: 'unavailable' } }, new Error('timeout'), { data: null }]) {
        assert.deepEqual(await dispatchSatelliteAwardMessages(client(result)), { unconfirmed: true });
    }
});

test('the existing authenticated delivery slot handles Messenger even without web push configured', () => {
    const worker = readFileSync(new URL('../pages/api/cron/push-dispatch.js', import.meta.url), 'utf8');
    const call = worker.indexOf('await dispatchSatelliteAwardMessages(supabase)');
    assert.ok(call > worker.indexOf('if (!authed) return') && call > worker.indexOf('const runId ='));
    assert.ok(call < worker.indexOf('if (!isPushConfigured())'));
});
