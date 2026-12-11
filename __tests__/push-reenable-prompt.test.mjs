/**
 * A device whose enrollment the server retired re-subscribes by itself on the
 * next open when permission is still granted, and otherwise gets a clear
 * one-tap ask -- never a nag after a deliberate block or opt-out (2026-12-11).
 *
 * Run: node --test __tests__/push-reenable-prompt.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reenableAction } from '../src/lib/push/reenable.mjs';
import { decideNudge, NUDGE_MOMENTS } from '../src/lib/push/enrollment-nudge.mjs';

const base = { supported: true, signedIn: true, optedOut: false };

test('granted: repair silently first; ask only when a retired enrollment could not be repaired', () => {
    assert.equal(reenableAction({ ...base, permission: 'granted' }), 'repair');
    assert.equal(reenableAction({ ...base, permission: 'granted', repairResult: { ok: true } }), null);
    assert.equal(reenableAction({ ...base, permission: 'granted', stopped: true, repairResult: { ok: false, error: 'x' } }), 'ask');
    assert.equal(reenableAction({ ...base, permission: 'granted', stopped: false, repairResult: { ok: false, error: 'x' } }), null);
    assert.equal(reenableAction({ ...base, permission: 'granted', stopped: true, repairResult: { ok: false, code: 'repair_not_enrolled' } }), null);
});

test('default permission (iOS forgot it): ask only for an enrollment the system retired', () => {
    assert.equal(reenableAction({ ...base, permission: 'default', stopped: true }), 'ask');
    assert.equal(reenableAction({ ...base, permission: 'default', stopped: false }), null);
    assert.equal(reenableAction({ ...base, permission: 'default', stopped: null }), null, 'could not tell is not stopped');
});

test('never ask after a deliberate block, an opt-out, signed out, or where push is unsupported', () => {
    assert.equal(reenableAction({ ...base, permission: 'denied', stopped: true }), null);
    assert.equal(reenableAction({ ...base, optedOut: true, permission: 'default', stopped: true }), null);
    assert.equal(reenableAction({ ...base, signedIn: false, permission: 'default', stopped: true }), null);
    assert.equal(reenableAction({ ...base, supported: false, permission: 'default', stopped: true }), null);
});

test('device_stopped is a real nudge moment under the same cool-downs', () => {
    assert.ok(NUDGE_MOMENTS.includes('device_stopped'));
    const device = { supported: true, permission: 'default', subscribed: false, optedOut: false };
    assert.deepEqual(decideNudge({ userId: 'u', moment: 'device_stopped', now: 10 * 86_400_000, device }), { show: true, variant: 'ask' });
    assert.equal(decideNudge({ userId: 'u', moment: 'device_stopped', now: 10 * 86_400_000, device: { ...device, permission: 'denied' } }).reason, 'blocked');
    assert.equal(decideNudge({ userId: 'u', moment: 'device_stopped', now: 10 * 86_400_000, device, ledger: { dismissals: 0, lastDismissedAt: 0, lastShownAt: 10 * 86_400_000 - 1000 } }).reason, 'asked_recently');
});

test('the sync hands the moment to the prompt host and never prompts itself; the prompt reads the server enrollment', () => {
    const sync = readFileSync(new URL('../src/components/notifications/PushSubscriptionSync.jsx', import.meta.url), 'utf8');
    assert.match(sync, /requestPushNudge\('device_stopped'\)/);
    assert.doesNotMatch(sync, /requestPermission/);
    assert.match(sync, /deviceEnrollmentStopped\(supabase, userId\)/);
    const prompt = readFileSync(new URL('../src/components/notifications/FirstRunNotificationPrompt.jsx', import.meta.url), 'utf8');
    assert.match(prompt, /device_stopped:\s*\{\s*title: 'Notifications Stopped On This Device'/);
    assert.match(prompt, /requested === 'device_stopped'\s*\?\s*\(await thisDeviceServerEnrolled\(supabase\)\) === true/);
    const client = readFileSync(new URL('../src/lib/push-client.js', import.meta.url), 'utf8');
    assert.match(client, /isSystemRetirement\(row\.last_failure_reason\)/);
});
