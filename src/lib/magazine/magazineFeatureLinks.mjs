/**
 * Links from the New On Smarter.Poker pages into each feature (Dan, 2026-12-22).
 *
 * Every entry on the New On Smarter.Poker pages (pp. 40-41) names a feature
 * and the page where a player finds it. The web edition shows a button under
 * each entry; the printed issue and the PDF print a small QR code beside each
 * entry with its short address under the text.
 *
 *   web    `magazineFeatureItemWebHref`  utm_source=magazine_web,
 *          utm_medium=issue_edition. Never mag_qr (MAG LAW 23): that source
 *          belongs to printed QR codes only.
 *   print  `magazineFeatureItemQrUrl`    the entry's own compiled qrUrl
 *          (utm_source=mag_qr), and only when the entry points at a player
 *          page on smarter.poker. An outside site, a staff page and the
 *          magazine itself never get a QR code.
 *
 * Pure, zero-dependency apart from sibling pure modules: safe for the browser
 * bundle, SSR, the PDF builder and node --test.
 */
import { isInternalPath } from './magazinePlayerRoutes.mjs';
import { MAGAZINE_SITE_URL, isSelfReferentialMagazineQr } from './magazineSchema.mjs';
import { MAGAZINE_WEB_MEDIUMS, tagMagazineFeatureUrl } from './magazineWebAttribution.mjs';

/** Page kinds whose entries carry a per-entry button (web) and QR code (print). */
export const MAGAZINE_FEATURE_LINK_KINDS = Object.freeze(['new_on_smarter_poker']);

/** Smallest printed size of an entry QR code, so a phone can scan it. */
export const MAGAZINE_ITEM_QR_MIN_IN = 0.6;
/** Printed size used on the page and in the PDF (0.62 in, about 16 mm). */
export const MAGAZINE_ITEM_QR_IN = 0.62;

/** Button labels: "Open <Feature>" for a short feature name, otherwise this. */
export const MAGAZINE_FEATURE_FALLBACK_LABEL = 'Try It Now';
const OPEN_LABEL_MAX_NAME = 22;

const SMARTER_POKER_HOSTS = new Set(['smarter.poker', 'www.smarter.poker']);
const SAFE_PATH_RE = /^\/[A-Za-z0-9\-._~/%?=&+,;:@!*'()]*$/;

function str(v) {
    return v == null ? '' : String(v);
}

function stripUtm(parsed) {
    for (const key of [...parsed.searchParams.keys()]) {
        if (/^utm_/i.test(key)) parsed.searchParams.delete(key);
    }
}

/**
 * The player page an entry points at, as a site path ("/hub/club-arena?x=1"),
 * or '' when the entry points anywhere else: an outside site, a staff or
 * operator page, a protocol-relative or script link, or nothing at all.
 * Print tags (utm_*) are removed.
 */
export function magazineFeatureItemPath(item) {
    const raw = str(item?.path).trim() || str(item?.url).trim();
    if (!raw) return '';
    let parsed;
    if (raw.startsWith('/') && !raw.startsWith('//')) {
        try {
            parsed = new URL(raw, MAGAZINE_SITE_URL);
        } catch {
            return '';
        }
    } else if (/^https:\/\//i.test(raw)) {
        try {
            parsed = new URL(raw);
        } catch {
            return '';
        }
        if (!SMARTER_POKER_HOSTS.has(parsed.hostname.toLowerCase())) return '';
    } else {
        return '';
    }
    stripUtm(parsed);
    const path = `${parsed.pathname}${parsed.search}`;
    if (!SAFE_PATH_RE.test(path)) return '';
    if (isInternalPath(path)) return '';
    return path;
}

/**
 * The web edition link for an entry, tagged for the web (magazine_web,
 * issue_edition), or '' when the entry has no player page on smarter.poker.
 */
export function magazineFeatureItemWebHref(item, { period = '' } = {}) {
    const path = magazineFeatureItemPath(item);
    if (!path) return '';
    return tagMagazineFeatureUrl(path, {
        medium: MAGAZINE_WEB_MEDIUMS.issueEdition,
        period,
        featureId: str(item?.releaseId),
    });
}

function titleWord(w) {
    if (/[A-Z]/.test(w.slice(1)) || /\d/.test(w) || /\./.test(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
}

function openLabel(name) {
    const clean = str(name).replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > OPEN_LABEL_MAX_NAME || /[:;!?,]/.test(clean)) return '';
    const words = clean.split(' ').map(titleWord).join(' ');
    return /^open\b/i.test(words) ? words : `Open ${words}`;
}

/**
 * The button's words, Title Case and short: "Open <Feature>" when the feature's
 * name is short, else "Open <Area>" (the part of Smarter.Poker it lives in, as
 * the feature wire names it), else "Try It Now".
 */
export function magazineFeatureItemCtaLabel(item) {
    return (
        openLabel(item?.title || item?.headline) ||
        openLabel(item?.category || item?.area) ||
        MAGAZINE_FEATURE_FALLBACK_LABEL
    );
}

/**
 * The QR target an entry prints, or ''. It is the entry's own compiled qrUrl
 * (print attribution, utm_source=mag_qr) and it prints only when:
 *   - the entry points at a player page on smarter.poker (magazineFeatureItemPath),
 *   - that page is not the magazine itself (isSelfReferentialMagazineQr),
 *   - the qrUrl is on smarter.poker and goes to that same page.
 */
export function magazineFeatureItemQrUrl(item) {
    const path = magazineFeatureItemPath(item);
    if (!path || isSelfReferentialMagazineQr(path)) return '';
    const qr = str(item?.qrUrl).trim();
    if (!/^https:\/\//i.test(qr)) return '';
    let parsed;
    try {
        parsed = new URL(qr);
    } catch {
        return '';
    }
    if (!SMARTER_POKER_HOSTS.has(parsed.hostname.toLowerCase())) return '';
    if (parsed.searchParams.get('utm_source') !== 'mag_qr') return '';
    stripUtm(parsed);
    const target = `${parsed.pathname}${parsed.search}`;
    let wanted;
    try {
        const w = new URL(path, MAGAZINE_SITE_URL);
        wanted = `${w.pathname}${w.search}`;
    } catch {
        return '';
    }
    return target === wanted ? qr : '';
}

/** True when the page kind prints per-entry QR codes and web buttons. */
export function isMagazineFeatureLinkKind(kind) {
    return MAGAZINE_FEATURE_LINK_KINDS.includes(str(kind));
}
