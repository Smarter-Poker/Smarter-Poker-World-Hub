/**
 * POST /api/push/test
 *
 * Self-test:  { endpoint }                -> only this signed-in enrollment
 * Admin test: { user_id, title, body }    -> pushes to any user (admin/god only)
 *
 * Test pushes bypass the per-type preference gate (see UNGATED_EVENTS in
 * push-prefs.js). If a user taps "Send Test" and gets nothing because of a
 * category toggle, the button has lied about the health of their subscription
 * and the whole diagnostic is worthless. They are still gated by mute_all and
 * push_enabled, because those are the user saying "stop" outright.
 */
import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { enqueuePush } from '../../../src/lib/push/push-enqueue';
import { isPushConfigured } from '../../../src/lib/push/web-push';

let _supabase = null;
function getSupabase() {
    if (!_supabase) _supabase = createClient();
    return _supabase;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, { max: 6, windowMs: 60_000, scope: 'push-test' })) return;

    if (!isPushConfigured()) {
        return res.status(503).json({ error: 'Push is not configured on this deployment', code: 'vapid_not_configured' });
    }

    const supabase = getSupabase();
    const { user } = await getServerUserWithFallback(req, supabase);
    if (!user?.id) return res.status(401).json({ error: 'Not authenticated' });

    const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body || {});
    let targetId = user.id;
    let event = 'self_test';
    let title = 'Smarter Poker';
    let text = 'This is a test notification from Smarter Poker.';

    if (body.user_id && body.user_id !== user.id) {
        // NEVER trust a body-supplied user id without checking the caller's role.
        const { data: me } = await supabase
            .from('profiles').select('role').eq('id', user.id).maybeSingle();
        if (!me || !['admin', 'god'].includes(me.role)) {
            return res.status(403).json({ error: 'Admin required to push to another user' });
        }
        targetId = body.user_id;
        event = 'admin_test';
        title = body.title || 'Smarter Poker';
        text = body.body || 'Test notification from an administrator.';
    } else {
        if (body.title) title = String(body.title);
        if (body.body) text = String(body.body);
    }

    // THIS DEVICE (2026-11-05). The tapping device names its endpoint so the
    // answer is about the phone in the person's hand, not "some device on the
    // account accepted it" (Dan's Mac answered for his dead iPhone).
    const deviceEndpoint = targetId === user.id && typeof body.endpoint === 'string' && body.endpoint.length <= 4096
        ? body.endpoint : null;
    // One user-initiated test remains bound to the requesting enrollment.
    // Return before dispatch so closing the app cannot cancel the request.
    if (body.lockScreen === true) {
        if (event !== 'self_test' || !deviceEndpoint) {
            return res.status(400).json({ error: 'This test requires the current device.' });
        }
        const { data: device, error } = await supabase.from('push_subscriptions')
            .select('is_active').eq('user_id', user.id).eq('endpoint', deviceEndpoint)
            .eq('is_active', true).maybeSingle();
        if (error || !device?.is_active) {
            return res.status(error ? 503 : 409).json({ error: 'Device enrollment could not be confirmed.' });
        }
        // The short label is for a person. Correlate only by the full unique tag.
        const testTag = 'lock-test-' + randomUUID();
        const testId = String(parseInt(testTag.slice(-8), 16) % 1000000).padStart(6, '0');
        const delaySeconds = 40;
        waitUntil((async () => {
            await new Promise(resolve => setTimeout(resolve, delaySeconds * 1000));
            // The normal sender checks preferences and ownership again at send time.
            const outcome = await enqueuePush(supabase, {
                userId: user.id, event: 'self_test', testEndpoint: deviceEndpoint,
                title: 'Smarter Poker', body: 'Lock Screen Test ' + testId,
                tag: testTag, url: '/hub/settings/notifications',
            });
            console.info('[push-lock-test]', testId, outcome.sent ? 'provider accepted' : 'unconfirmed');
        })());
        return res.status(202).json({ testId, testTag, delaySeconds, deviceReceiptUnknown: true, presentationUnknown: true });
    }

    const startedAt = new Date(Date.now() - 1000).toISOString();

    const result = await enqueuePush(supabase, {
        userId: targetId,
        title,
        body: text,
        url: '/hub/settings/notifications',
        event,
        ...(event === 'self_test' ? { testEndpoint: deviceEndpoint } : {}),
        tag: `test:${targetId}`,
    });

    if (result.skipped) {
        return res.status(200).json({
            ok: false,
            sent: 0,
            providerAccepted: false,
            queued: false,
            deviceReceiptUnknown: true,
            presentationUnknown: true,
            reason: result.reason,
            hint: result.reason === 'mute_all'
                ? 'Mute All is switched on in your notification settings.'
                : result.reason === 'push_disabled'
                    ? 'Push is switched off in your notification settings.'
                    : undefined,
        });
    }

    const report = await deviceReport(supabase, targetId, deviceEndpoint, startedAt);

    return res.status(200).json({
        ok: result.sent,
        sent: result.accepted,
        providerAccepted: result.sent === true,
        queued: !result.sent && Boolean(result.outboxId) && report.hasActiveSubscriptions !== false,
        // Self-tests have no per-push device receipt. An endpoint timestamp
        // cannot establish that this test appeared, played a sound or a banner.
        deviceReceiptUnknown: true,
        presentationUnknown: true,
        outboxId: result.outboxId,
        reason: !result.sent && report.hasActiveSubscriptions === false ? 'no_subscription' : result.reason,
        ...report,
    });
}

/**
 * Endpoint history after the attempt, not proof that this test was displayed.
 * thisDevice/reached are deprecated recent-provider-acceptance hints retained
 * for older clients. A generic last_receipt_at is not tied to this outbox row.
 */
async function deviceReport(supabase, userId, deviceEndpoint, startedAt) {
    const unknown = {
        devices: [], deviceStatusUnknown: true, thisDevice: null,
        thisDeviceEnrolled: null, thisDeviceProviderAcceptedRecently: null, lastDeviceReceiptAt: null,
        thisDeviceReason: 'This device status could not be checked.',
    };
    try {
        const { data, error } = await supabase.from('push_subscriptions')
            .select('endpoint, device_label, is_active, last_used_at, last_receipt_at, last_failure_reason')
            .eq('user_id', userId).eq('is_active', true);
        if (error || !Array.isArray(data)) return unknown;
        const rows = data;
        const reached = (r) => r.last_used_at && r.last_used_at >= startedAt;
        const devices = rows.map((r) => ({ label: r.device_label || 'Device', reached: Boolean(reached(r)) }));
        const report = {
            devices, deviceStatusUnknown: false, hasActiveSubscriptions: rows.length > 0,
            thisDeviceEnrolled: null, thisDeviceProviderAcceptedRecently: null, lastDeviceReceiptAt: null,
        };
        if (!deviceEndpoint) return report;
        const mine = rows.find((r) => r.endpoint === deviceEndpoint);
        if (!mine) return { ...report, thisDevice: false, thisDeviceEnrolled: false, thisDeviceReason: 'This device is not enrolled for notifications on this account.' };
        const enrolled = {
            ...report, thisDeviceEnrolled: true,
            thisDeviceProviderAcceptedRecently: Boolean(reached(mine)),
            lastDeviceReceiptAt: mine.last_receipt_at || null,
        };
        if (!reached(mine)) return { ...enrolled, thisDevice: false, thisDeviceReason: 'No recent push-service acceptance was recorded for this device.' };
        return { ...enrolled, thisDevice: true };
    } catch {
        return unknown;
    }
}

function safeParse(s) {
    try { return JSON.parse(s); } catch { return {}; }
}
