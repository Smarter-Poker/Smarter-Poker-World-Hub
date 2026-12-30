/**
 * PERSONAL PREFILLED SIGNUP LINKS (Dan, 2026-12-19, Route A)
 * ═══════════════════════════════════════════════════════════════════════════
 * Meta does not pass what a lead typed into the lead form through the form's
 * Thank You button, so the signup page cannot read it from that click. A
 * personal link is generated per lead from the lead alert data and texted to
 * that lead instead:
 *
 *   https://smarter.poker/i/ZG9YGMZ?fn=Jane&ln=Doe&email=jane%40x.com&phone=5125550100
 *
 * Parameter names (exact):  fn, ln, email, phone   (also: name = full name)
 *
 * - /i/<code> and /auth/signup move the details into a 10-minute cookie and
 *   redirect to the clean address on the server, before any script runs, so
 *   the Meta pixel, PostHog and logs of page views never see a lead's details.
 * - /auth/signup fills First Name, Last Name and Email; the password, the
 *   alias and every submit stay with the person.
 * - Signup collects no phone (law: the-welcome-package-is-earned-by-phone-
 *   verification). The phone is held in this browser for 30 minutes and
 *   prefilled on /hub/verify-phone, where the number is actually verified.
 *
 * Every value is sanitized here and only ever fills an editable field. A link
 * can never submit, verify, or attribute anything on its own.
 */

export const PREFILL_PARAM_KEYS = Object.freeze(['fn', 'ln', 'email', 'phone', 'name']);
export const PREFILL_PHONE_STORAGE_KEY = 'sp-signup-prefill-phone';
export const PREFILL_PHONE_TTL_MS = 30 * 60 * 1000;
export const PREFILL_EMAIL_STORAGE_KEY = 'sp-signup-prefill-email';
export const PREFILL_EMAIL_TTL_MS = 10 * 60 * 1000;
/**
 * The details never stay in a page address. A URL is read by the Meta pixel,
 * PostHog and the pagehide PageView beacon, so a page that renders with
 * ?email= would send a lead's email and phone to third parties. The server
 * moves them into this short-lived first-party cookie and redirects to the
 * clean address before any script runs; /auth/signup reads it once and clears it.
 */
export const PREFILL_COOKIE = 'sp_signup_prefill';
export const PREFILL_COOKIE_TTL_S = 10 * 60;
/** Every query key that can carry a detail (including encrypted ?p=), so none survives the redirect. */
const ALL_PREFILL_KEYS = ['p', 'fn', 'ln', 'email', 'phone', 'name', 'first_name', 'firstName', 'last_name', 'lastName', 'full_name', 'phone_number'];

const first = (value) => (Array.isArray(value) ? value[0] : value);

/** Letters (any script), spaces, apostrophes, hyphens and periods; 60 chars. */
export function cleanPrefillName(raw) {
    if (typeof raw !== 'string') return '';
    return raw.normalize('NFC').replace(/[^\p{L}\p{M}' .-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
}

export function cleanPrefillEmail(raw) {
    if (typeof raw !== 'string') return '';
    const email = raw.trim().toLowerCase();
    return email.length <= 254 && /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,24}$/.test(email) ? email : '';
}

/** A US 10-digit number, or +E.164 (8-15 digits). Anything else is dropped. */
export function cleanPrefillPhone(raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') return '';
    const text = String(raw).trim();
    const digits = text.replace(/\D/g, '');
    if (text.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : '';
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    return '';
}

/** Pure: a router/URL query -> the sanitized prefill values (empty strings when absent). */
export function parseSignupPrefill(query = {}) {
    let firstName = cleanPrefillName(first(query.fn) ?? first(query.first_name) ?? first(query.firstName));
    let lastName = cleanPrefillName(first(query.ln) ?? first(query.last_name) ?? first(query.lastName));
    const fullName = cleanPrefillName(first(query.name) ?? first(query.full_name));
    if (fullName && !firstName && !lastName) {
        const parts = fullName.split(' ');
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ');
    }
    return {
        firstName,
        lastName,
        email: cleanPrefillEmail(first(query.email)),
        phone: cleanPrefillPhone(first(query.phone) ?? first(query.phone_number)),
    };
}

/** Only the recognized, sanitized prefill keys, ready to append to another URL. */
export function prefillSearchParams(query = {}) {
    const { firstName, lastName, email, phone } = parseSignupPrefill(query);
    const params = new URLSearchParams();
    if (firstName) params.set('fn', firstName);
    if (lastName) params.set('ln', lastName);
    if (email) params.set('email', email);
    if (phone) params.set('phone', phone);
    return params;
}

/** Build the personal link texted to one lead. `inviteCode` is the host's /i/ code. */
export function buildPersonalSignupLink({ inviteCode, firstName, lastName, fullName, email, phone, origin = 'https://smarter.poker' } = {}) {
    const code = String(inviteCode || '').trim().toUpperCase();
    const base = /^[A-HJ-NP-Z2-9]{7}$/.test(code) ? `${origin}/i/${code}` : `${origin}/auth/signup`;
    const params = prefillSearchParams({ fn: firstName, ln: lastName, name: fullName, email, phone });
    const search = params.toString();
    return search ? `${base}?${search}` : base;
}

function storage() {
    try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

/** Keep the link's phone for the verify step. Never overwrites a newer value with nothing. */
export function rememberPrefillPhone(phone, now = Date.now(), store = storage()) {
    const clean = cleanPrefillPhone(phone);
    if (!clean || !store) return false;
    try { store.setItem(PREFILL_PHONE_STORAGE_KEY, JSON.stringify({ phone: clean, savedAt: now })); return true; } catch { return false; }
}

/** The remembered phone if it is still inside 30 minutes; expired or malformed records are removed. */
export function readPrefillPhone(now = Date.now(), store = storage()) {
    if (!store) return '';
    try {
        const raw = store.getItem(PREFILL_PHONE_STORAGE_KEY);
        if (!raw) return '';
        const record = JSON.parse(raw);
        const phone = cleanPrefillPhone(record?.phone);
        const savedAt = Number(record?.savedAt);
        if (phone && Number.isFinite(savedAt) && savedAt <= now + 60_000 && now - savedAt < PREFILL_PHONE_TTL_MS) return phone;
        store.removeItem(PREFILL_PHONE_STORAGE_KEY);
        return '';
    } catch { return ''; }
}

export function clearPrefillPhone(store = storage()) {
    try { store?.removeItem(PREFILL_PHONE_STORAGE_KEY); } catch { /* ignore */ }
}

function sessionStore() {
    try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
}

/** Remember a lead's prefilled email in sessionStorage for 10 minutes so phone-only Facebook OAuth callbacks can pre-fill recoveryEmail. */
export function rememberPrefillEmail(email, now = Date.now(), store = sessionStore()) {
    const clean = cleanPrefillEmail(email);
    if (!clean || !store) return false;
    try { store.setItem(PREFILL_EMAIL_STORAGE_KEY, JSON.stringify({ email: clean, savedAt: now })); return true; } catch { return false; }
}

/** Read and consume the remembered prefill email if still within 10 minutes. */
export function readPrefillEmail(now = Date.now(), store = sessionStore()) {
    if (!store) return '';
    try {
        const raw = store.getItem(PREFILL_EMAIL_STORAGE_KEY);
        if (!raw) return '';
        store.removeItem(PREFILL_EMAIL_STORAGE_KEY);
        const record = JSON.parse(raw);
        const email = cleanPrefillEmail(record?.email);
        const savedAt = Number(record?.savedAt);
        if (email && Number.isFinite(savedAt) && savedAt <= now + 60_000 && now - savedAt < PREFILL_EMAIL_TTL_MS) return email;
        return '';
    } catch { return ''; }
}

/** True when the query carries any detail key (valid or not): it must be stripped. */
export function hasPrefillParams(query = {}) {
    return ALL_PREFILL_KEYS.some((key) => query[key] !== undefined);
}

/** The same query with every detail key removed, as a search string ("" or "?a=b"). */
export function searchWithoutPrefill(query = {}, dropKeys = []) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
        if (ALL_PREFILL_KEYS.includes(key) || dropKeys.includes(key)) continue;
        for (const v of [].concat(value)) if (v !== undefined && v !== null) params.append(key, String(v));
    }
    const s = params.toString();
    return s ? `?${s}` : '';
}

function appendSetCookie(res, cookie) {
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), cookie]);
}

/**
 * SERVER: move the query's details (or a decrypted ?p= payload) into the short-lived cookie.
 * Returns true when a cookie was written (at least one valid detail). Invalid-only queries
 * write nothing but are still stripped by the caller.
 */
export function writePrefillCookie(res, query = {}, secure = process.env.NODE_ENV === 'production', decryptedOverride = null) {
    const prefill = decryptedOverride
        ? parseSignupPrefill({ fn: decryptedOverride.firstName, ln: decryptedOverride.lastName, email: decryptedOverride.email, phone: decryptedOverride.phone })
        : parseSignupPrefill(query);
    const rawOffer = String(decryptedOverride?.offer ?? first(query?.offer) ?? '').trim().toLowerCase();
    const cleanOffer = rawOffer === 'chips25' || rawOffer === 'ticket35' ? rawOffer : '';
    const cleanAdId = typeof decryptedOverride?.adId === 'string' && /^[0-9A-Za-z_-]{1,64}$/.test(decryptedOverride.adId.trim())
        ? decryptedOverride.adId.trim()
        : '';
    const cleanFormId = typeof decryptedOverride?.formId === 'string' && /^[0-9A-Za-z_-]{1,64}$/.test(decryptedOverride.formId.trim())
        ? decryptedOverride.formId.trim()
        : '';
    const cleanLeadgenId = typeof decryptedOverride?.leadgenId === 'string' && /^[0-9]{5,32}$/.test(decryptedOverride.leadgenId.trim())
        ? decryptedOverride.leadgenId.trim()
        : '';
    if (!prefill.firstName && !prefill.lastName && !prefill.email && !prefill.phone && !cleanOffer) return false;
    const payload = {
        ...prefill,
        ...(cleanOffer ? { offer: cleanOffer } : {}),
        ...(cleanAdId ? { adId: cleanAdId } : {}),
        ...(cleanFormId ? { formId: cleanFormId } : {}),
        ...(cleanLeadgenId ? { leadgenId: cleanLeadgenId } : {}),
    };
    const value = encodeURIComponent(JSON.stringify(payload));
    appendSetCookie(res, `${PREFILL_COOKIE}=${value}; Max-Age=${PREFILL_COOKIE_TTL_S}; Path=/auth/signup; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
    return true;
}

/** SERVER: read the cookie once (re-sanitized) and clear it. */
export function takePrefillCookie(req, res, secure = process.env.NODE_ENV === 'production') {
    const header = String(req?.headers?.cookie || '');
    const part = header.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${PREFILL_COOKIE}=`));
    if (!part) return null;
    appendSetCookie(res, `${PREFILL_COOKIE}=; Max-Age=0; Path=/auth/signup; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
    try {
        const raw = JSON.parse(decodeURIComponent(part.slice(PREFILL_COOKIE.length + 1)));
        const clean = parseSignupPrefill({ fn: raw?.firstName, ln: raw?.lastName, email: raw?.email, phone: raw?.phone });
        const rawOffer = String(raw?.offer || '').trim().toLowerCase();
        const cleanOffer = rawOffer === 'chips25' || rawOffer === 'ticket35' ? rawOffer : '';
        const cleanAdId = typeof raw?.adId === 'string' && /^[0-9A-Za-z_-]{1,64}$/.test(raw.adId.trim()) ? raw.adId.trim() : '';
        const cleanFormId = typeof raw?.formId === 'string' && /^[0-9A-Za-z_-]{1,64}$/.test(raw.formId.trim()) ? raw.formId.trim() : '';
        const cleanLeadgenId = typeof raw?.leadgenId === 'string' && /^[0-9]{5,32}$/.test(raw.leadgenId.trim()) ? raw.leadgenId.trim() : '';
        if (!clean.firstName && !clean.lastName && !clean.email && !clean.phone && !cleanOffer) return null;
        return {
            ...clean,
            ...(cleanOffer ? { offer: cleanOffer } : {}),
            ...(cleanAdId ? { adId: cleanAdId } : {}),
            ...(cleanFormId ? { formId: cleanFormId } : {}),
            ...(cleanLeadgenId ? { leadgenId: cleanLeadgenId } : {}),
        };
    } catch {
        return null;
    }
}
