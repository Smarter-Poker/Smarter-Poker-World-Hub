/* ===========================================================================
   FRONT DOOR GATE (server). The decision behind POST /api/auth/front-door.
   ===========================================================================

   Order, and why:
     1. Shape. Unknown action or a signup without a usable email: 400.
     2. BotID verdict (botGate.mjs). A definite bot: 403, nothing counted,
        nothing recorded. FAIL CLOSED on a bot verdict.
     3. Durable caps (check_rate_limit_strict) per hashed address AND per
        first-party device cookie, per action (frontDoor.mjs). Over either:
        429 with Retry-After. If the caps cannot be counted (no secret, no
        database, an error): 503. BotID being unavailable is accepted ONLY
        here, behind a cap that was actually counted: FAIL OPEN on a provider
        outage only where a durable rate limit still applies.
     4. Signup only: a 15-minute pass for this email
        (public.fn_front_door_pass_issue; the database stores a salted HMAC of
        the email, never the address itself). The database hook uses it.

   Everything is injected so the tests can drive every branch; the route file
   supplies the real BotID check, Supabase admin client and secret.  */
import { FRONT_DOOR_ACTIONS, FRONT_DOOR_MESSAGES, isFrontDoorAction } from './frontDoor.mjs';

export const DEVICE_COOKIE = 'sp_fd_device';
const DEVICE_MAX_AGE = 400 * 24 * 60 * 60;
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,189}\.[^@\s]{2,}$/;

export function cleanEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim().toLowerCase();
    return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

function readCookie(req, name) {
    const raw = String(req?.headers?.cookie || '');
    for (const part of raw.split(';')) {
        const [k, ...v] = part.trim().split('=');
        if (k === name) return v.join('=');
    }
    return null;
}

function appendSetCookie(res, cookie) {
    const prior = res.getHeader?.('Set-Cookie');
    const list = prior ? (Array.isArray(prior) ? prior : [String(prior)]) : [];
    res.setHeader('Set-Cookie', [...list, cookie]);
}

/** The first-party device id: the existing cookie when well formed, else a new one. */
export function deviceIdFor(req, res, crypto) {
    const existing = readCookie(req, DEVICE_COOKIE);
    if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
    const id = crypto.randomBytes(32).toString('hex');
    appendSetCookie(res, `${DEVICE_COOKIE}=${id}; Path=/; Max-Age=${DEVICE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
    return id;
}

/** One durable counter step: 'ok' inside the cap, 'over' past it, 'error' when it cannot be counted. */
export async function countDurable(db, key, { max, windowSeconds }) {
    if (!db || !key) return 'error';
    try {
        const { data, error } = await db.rpc('check_rate_limit_strict', {
            p_key: String(key).slice(0, 240),
            p_limit: max,
            p_window_seconds: windowSeconds,
        });
        if (error) return 'error';
        return data === true ? 'ok' : 'over';
    } catch {
        return 'error';
    }
}

/**
 * deps: { db, verdictFor(req), addressKey(req), crypto, secret }
 * Returns { status, body, headers? }. Never throws.
 */
export async function decideFrontDoor(req, res, deps) {
    const body = req?.body && typeof req.body === 'object' ? req.body : {};
    const action = body.action;
    if (!isFrontDoorAction(action)) return { status: 400, body: { error: 'Unknown Request' } };
    let email = null;
    if (action === 'signup') {
        email = cleanEmail(body.email);
        if (!email) return { status: 400, body: { error: 'Please Enter A Valid Email Address' } };
    }

    const bot = await deps.verdictFor(req);
    if (bot.verdict === 'bot') {
        console.warn(`[front-door] refused ${action}: bot verdict${bot.verified ? ' (verified bot)' : ''}`);
        return { status: 403, body: { error: FRONT_DOOR_MESSAGES.bot } };
    }

    const address = deps.addressKey(req);
    let deviceKey = null;
    if (deps.crypto && typeof deps.secret === 'string' && deps.secret.length >= 16) {
        const deviceId = deviceIdFor(req, res, deps.crypto);
        deviceKey = 'd:' + deps.crypto.createHmac('sha256', deps.secret)
            .update('sp-front-door-device:v1:' + deviceId).digest('hex').slice(0, 32);
    }
    const caps = FRONT_DOOR_ACTIONS[action];
    const [byAddress, byDevice] = await Promise.all([
        countDurable(deps.db, address && `fd:${action}:${address}`, caps.address),
        countDurable(deps.db, deviceKey && `fd:${action}:${deviceKey}`, caps.device),
    ]);
    if (byAddress === 'over' || byDevice === 'over') {
        const retry = byAddress === 'over' ? caps.address.windowSeconds : caps.device.windowSeconds;
        return { status: 429, body: { error: FRONT_DOOR_MESSAGES.limited }, headers: { 'Retry-After': String(retry) } };
    }
    if (byAddress !== 'ok' || byDevice !== 'ok') {
        console.warn(`[front-door] ${action}: durable limit could not be counted; refusing (bot verdict ${bot.verdict})`);
        return { status: 503, body: { error: FRONT_DOOR_MESSAGES.unavailable } };
    }
    if (bot.verdict === 'unavailable') {
        console.warn(`[front-door] ${action}: BotID unavailable, admitted behind the durable limit`);
    }

    if (action === 'signup') {
        try {
            const { error } = await deps.db.rpc('fn_front_door_pass_issue', {
                p_email: email,
                p_action: 'signup',
                p_reporter: address,
            });
            if (error) throw new Error(error.message || 'pass refused');
        } catch (error) {
            console.warn('[front-door] signup pass could not be recorded:', String(error?.message || error).slice(0, 160));
            return { status: 503, body: { error: FRONT_DOOR_MESSAGES.unavailable } };
        }
    }
    return { status: 200, body: { ok: true } };
}
