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
 * - /i/<code> forwards these to /auth/signup unchanged (pages/i/[code].js).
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

/** Append sanitized prefill params to a same-origin relative href. */
export function withSignupPrefill(href, query = {}) {
    if (typeof href !== 'string' || !href) return href;
    const extra = prefillSearchParams(query);
    if (![...extra.keys()].length) return href;
    const url = new URL(href, 'https://smarter.poker');
    for (const [key, value] of extra) if (!url.searchParams.has(key)) url.searchParams.set(key, value);
    return `${url.pathname}${url.search}${url.hash}`;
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
