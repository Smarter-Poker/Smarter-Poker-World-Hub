/**
 * SIGN-IN DEVICES (2026-12-11, player protection). SERVER ONLY.
 *
 * A browser is recognised by a random 256-bit id kept in an HttpOnly, Secure,
 * SameSite=Lax cookie that this server sets and page script cannot read. The
 * database never sees that id: it stores device_key, an HMAC-SHA256 of
 * "<account id>:<device id>" (so one browser gives every account a different,
 * unlinkable key), plus a short label such as "Chrome On macOS". No IP
 * address and no raw user agent is stored.
 *
 * The HMAC key is a fixed, versioned label rather than an environment secret:
 * the id it hashes is already 256 random bits, so a secret would add nothing
 * a reader of the table could use, and rotating one would make every browser
 * look new and send every player a false "new sign-in" notice.
 *
 * Database side: Club Arena migration 20261211200557
 * (fn_account_sign_in_device_record and friends, service role only).
 */
import crypto from 'node:crypto';

export const DEVICE_COOKIE = 'sp_device';
/** Chrome caps a cookie's lifetime at 400 days; ask for exactly that. */
export const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;
const KEY_LABEL = 'smarter.poker sign-in device v1';
const DEVICE_ID = /^[A-Za-z0-9_-]{43}$/;

/** The request's bearer token, or null. Only its session id claim is read, after verification. */
export function bearerToken(req) {
    const header = req?.headers?.authorization;
    if (typeof header !== 'string' || !/^Bearer\s+/i.test(header)) return null;
    const token = header.replace(/^Bearer\s+/i, '').trim();
    return token.length >= 20 ? token : null;
}

/** A fresh random device id (32 bytes, base64url, 43 characters). */
export function newDeviceId() {
    return crypto.randomBytes(32).toString('base64url');
}

/** The device id carried by the request's cookie, or null when absent or malformed. */
export function readDeviceId(req) {
    const header = req?.headers?.cookie;
    if (typeof header !== 'string' || !header) return null;
    for (const part of header.split(';')) {
        const eq = part.indexOf('=');
        if (eq < 0) continue;
        if (part.slice(0, eq).trim() !== DEVICE_COOKIE) continue;
        const value = part.slice(eq + 1).trim();
        return DEVICE_ID.test(value) ? value : null;
    }
    return null;
}

/** The Set-Cookie value for a device id. HttpOnly and Secure always. */
export function deviceCookie(deviceId) {
    return `${DEVICE_COOKIE}=${deviceId}; Path=/; Max-Age=${DEVICE_COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

/** The per-account device key stored in the database (64 lowercase hex). */
export function deviceKey(userId, deviceId) {
    if (!userId || !deviceId) return null;
    return crypto.createHmac('sha256', KEY_LABEL).update(`${String(userId).toLowerCase()}:${deviceId}`).digest('hex');
}

/**
 * A short, Title Case description of the browser and system from a user
 * agent, e.g. "Chrome On macOS", "Safari On iPhone". Order matters: Edge,
 * Opera and Samsung Internet also say "Chrome", and Chrome also says "Safari".
 */
export function describeDevice(userAgent) {
    const ua = typeof userAgent === 'string' ? userAgent.slice(0, 512) : '';
    if (!ua) return 'Unknown Device';
    let browser = 'Browser';
    if (/SmarterPoker|Capacitor/i.test(ua)) browser = 'Smarter.Poker App';
    else if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
    else if (/SamsungBrowser\//.test(ua)) browser = 'Samsung Internet';
    else if (/FxiOS\/|Firefox\//.test(ua)) browser = 'Firefox';
    else if (/CriOS\/|Chrome\/|Chromium\//.test(ua)) browser = 'Chrome';
    else if (/Safari\//.test(ua)) browser = 'Safari';

    let system = '';
    if (/iPhone/.test(ua)) system = 'iPhone';
    else if (/iPad/.test(ua)) system = 'iPad';
    else if (/Android/.test(ua)) system = 'Android';
    else if (/CrOS/.test(ua)) system = 'ChromeOS';
    else if (/Windows/.test(ua)) system = 'Windows';
    else if (/Mac OS X|Macintosh/.test(ua)) system = 'macOS';
    else if (/Linux/.test(ua)) system = 'Linux';

    return (system ? `${browser} On ${system}` : browser).slice(0, 80);
}

/** "Dec 11, 2026 At 3:42 PM CST": always Central time, as the site states times. */
export function centralTime(at = new Date()) {
    const date = at instanceof Date ? at : new Date(at);
    const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }).format(date);
    const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(date);
    return `${day} At ${time}`;
}

/** Where "Not You? Sign Out Everywhere" lands: Settings > Account, confirm open. */
export const SIGN_OUT_EVERYWHERE_URL = '/hub/settings?section=account&protect=sign-out-everywhere';

/** The notice, in the site's Title Case. No em dashes. */
export function newSignInNotice({ deviceLabel, at = new Date() } = {}) {
    const device = deviceLabel || 'Unknown Device';
    const when = centralTime(at);
    const title = 'New Sign-In To Your Account';
    const body = `${device} Signed In On ${when}. If This Was You, There Is Nothing To Do. Not You? Sign Out Everywhere And Change Your Password.`;
    return { title, body, device, when, url: SIGN_OUT_EVERYWHERE_URL, actionLabel: 'Not You? Sign Out Everywhere' };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The email form of the notice. `origin` is this site's own origin. */
export function newSignInEmail(notice, origin = 'https://smarter.poker') {
    const link = `${origin}${notice.url}`;
    const text = `${notice.title}\n\n${notice.body}\n\n${notice.actionLabel}: ${link}\n`;
    const html = [
        '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111;">',
        `<p style="font-size:18px;font-weight:700;margin:0 0 12px;">${escapeHtml(notice.title)}</p>`,
        `<p style="margin:0 0 12px;"><strong>${escapeHtml(notice.device)}</strong> Signed In On ${escapeHtml(notice.when)}.</p>`,
        '<p style="margin:0 0 16px;">If This Was You, There Is Nothing To Do.</p>',
        `<p style="margin:0 0 16px;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#1877F2;color:#fff;text-decoration:none;border-radius:8px;font-weight:700;">${escapeHtml(notice.actionLabel)}</a></p>`,
        '<p style="margin:0;color:#555;font-size:13px;">Then Change Your Password From The Sign-In Page.</p>',
        '</div>',
    ].join('');
    return { subject: 'New Sign-In To Your Smarter.Poker Account', text, html };
}
