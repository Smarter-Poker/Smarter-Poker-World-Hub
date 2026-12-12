/**
 * RECORD A SIGN-IN DEVICE AND TELL THE PLAYER ABOUT A NEW ONE (2026-12-11).
 * SERVER ONLY. Never throws: a sign-in must never fail because of this.
 *
 * recordSignInDevice() names the browser (sets the HttpOnly device cookie when
 * it has none), writes the durable record through
 * fn_account_sign_in_device_record, and, when the database answers notify
 * (a browser this account has never used, on an account that already has a
 * recorded device), hands deliverNewSignInNotice() to `defer` (Vercel
 * waitUntil) so the caller's response never waits for mail or push. The
 * device row is 'pending' from that answer until the outcome is recorded, so
 * an interrupted delivery leaves evidence rather than silence.
 *
 * The notice goes through the platform's own paths: notify() (the bell row in
 * public.notifications, which Realtime rings, plus web push) and the account's
 * own Auth email address through sendTransactionalEmail(). The email matters
 * most: whoever signed in can see the bell, the owner reads their inbox.
 */
import { readDeviceId, newDeviceId, deviceCookie, deviceKey, describeDevice, newSignInNotice, newSignInEmail } from './signInDevice.mjs';
import { sessionIdOf } from '../horses/playerSessionAccess.mjs';
import { notify } from '../notify';
import { sendTransactionalEmail, isDeliverableAddress } from '../email/transactionalEmail.mjs';
import { recordDeviceAccountSightingAndAlert } from './authAnomalyAlerts.mjs';

const SITE_ORIGIN = 'https://smarter.poker';

function appendSetCookie(res, cookie) {
    const prior = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : res.headers?.['Set-Cookie'];
    const list = Array.isArray(prior) ? prior : prior ? [String(prior)] : [];
    res.setHeader('Set-Cookie', [...list, cookie]);
}

/**
 * The browser's device id, minting one (and its cookie) when the request has
 * none. Returns { deviceId, minted }.
 */
export function ensureDeviceId(req, res) {
    const existing = readDeviceId(req);
    if (existing) return { deviceId: existing, minted: false };
    const deviceId = newDeviceId();
    appendSetCookie(res, deviceCookie(deviceId));
    return { deviceId, minted: true };
}

export async function deliverNewSignInNotice(db, { userId, deviceId, deviceLabel, at = new Date(), origin = SITE_ORIGIN } = {}) {
    const notice = newSignInNotice({ deviceLabel, at });
    const channels = { in_app: false, push: false, email: false };
    try {
        const sent = await notify(db, {
            userId,
            type: 'system',
            title: notice.title,
            body: notice.body,
            url: notice.url,
            tag: `new-sign-in:${deviceId}`,
            requireInteraction: true,
            data: { kind: 'new_device_sign_in', device_id: deviceId, action_label: notice.actionLabel },
        });
        channels.in_app = sent?.ok === true;
        channels.push = Boolean(sent?.push?.sent || sent?.push?.outboxId);
    } catch (error) {
        console.warn('[sign-in-device] in-app notice failed:', error?.message || error);
    }
    try {
        const { data, error } = await db.auth.admin.getUserById(userId);
        const address = !error && data?.user?.email;
        if (isDeliverableAddress(address)) {
            const mail = newSignInEmail(notice, origin);
            const sent = await sendTransactionalEmail({
                to: address,
                subject: mail.subject,
                text: mail.text,
                html: mail.html,
                idempotencyKey: `new-sign-in:${deviceId}`,
            });
            channels.email = sent?.ok === true;
        }
    } catch (error) {
        console.warn('[sign-in-device] email notice failed:', error?.message || error);
    }
    const delivered = channels.in_app || channels.email;
    try {
        const { error } = await db.rpc('fn_account_sign_in_device_notice_result', {
            p_user_id: userId, p_device_id: deviceId, p_delivered: delivered, p_channels: channels,
        });
        if (error) console.warn('[sign-in-device] notice outcome not recorded:', error.message);
    } catch (error) {
        console.warn('[sign-in-device] notice outcome not recorded:', error?.message || error);
    }
    return { delivered, channels };
}

/**
 * @param db      service-role client
 * @param req     the verified caller's request (cookie, user agent, bearer token)
 * @param res     its response (receives the device cookie when minted)
 * @param userId  the VERIFIED caller's id; never a value from the request
 * @param token   the caller's access token (only its session id is read)
 * @param isSignIn true at a sign-in; false for a sighting, which never notifies
 * @param defer   run the notice after the response (waitUntil); default awaits
 * @param mint    false: record only a browser that already carries a device
 *                cookie (a cross-origin or scripted caller cannot keep one, and
 *                would otherwise look new every time)
 */
export async function recordSignInDevice(db, { req, res, userId, token, isSignIn = true, defer, mint = true } = {}) {
    try {
        if (!db || !userId) return { ok: false, notify: false };
        if (!mint && !readDeviceId(req)) return { ok: true, notify: false, skipped: 'no_device_cookie' };
        const { deviceId: rawId, minted } = ensureDeviceId(req, res);
        const deviceLabel = describeDevice(req?.headers?.['user-agent']);
        const { data, error } = await db.rpc('fn_account_sign_in_device_record', {
            p_user_id: userId,
            p_device_key: deviceKey(userId, rawId),
            p_device_label: deviceLabel,
            p_session_id: token ? sessionIdOf(token) : null,
            p_is_sign_in: isSignIn === true,
        });
        if (error || !data || typeof data !== 'object') {
            if (error) console.warn('[sign-in-device] record failed:', error.message);
            return { ok: false, notify: false, minted };
        }
        const shouldNotify = data.notify === true && Boolean(data.device_id);
        const shouldCheckAnomaly = isSignIn === true && Boolean(rawId);
        if (shouldNotify || shouldCheckAnomaly) {
            const work = (async () => {
                const tasks = [];
                if (shouldNotify) {
                    tasks.push(deliverNewSignInNotice(db, { userId, deviceId: data.device_id, deviceLabel }));
                }
                if (shouldCheckAnomaly) {
                    tasks.push(recordDeviceAccountSightingAndAlert({
                        rawDeviceId: rawId,
                        userId,
                        deviceLabel,
                    }));
                }
                await Promise.allSettled(tasks);
            })();
            if (typeof defer === 'function') defer(work);
            else await work;
        }
        return { ok: true, notify: shouldNotify, isNew: data.is_new === true, minted, deviceLabel };
    } catch (error) {
        console.warn('[sign-in-device] record threw:', error?.message || error);
        return { ok: false, notify: false };
    }
}
