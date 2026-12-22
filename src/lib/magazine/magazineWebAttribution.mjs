/**
 * Who tries a feature from the magazine on the web (Dan, 2026-12-22).
 *
 * Every "Try It On Smarter.Poker" link on the Live Edition, and the feature
 * link in the newsstand's Live Edition box, carries web attribution so a visit
 * can be counted, and fires one click event so a click is counted even when
 * the visitor is already on the site (PostHog keeps the first UTM of a
 * session, so a second click would otherwise disappear).
 *
 *   utm_source   magazine_web   (never mag_qr: that source belongs to the
 *                                printed QR codes, MAG LAW 23)
 *   utm_medium   live_edition | newsstand_strip | issue_edition (the
 *                "Open" button under each New On Smarter.Poker entry in
 *                the web edition of an issue)
 *   utm_campaign mag_<YYYY-MM>  (the issue the Live Edition is building)
 *   utm_content  the feature's release-note id
 *
 * Pure, zero-dependency: safe for the browser bundle, SSR and node --test.
 */
import { sanitizeUtmTag } from '../newsletter/utmAttribution.mjs';

export const MAGAZINE_WEB_UTM_SOURCE = 'magazine_web';
export const MAGAZINE_FEATURE_CLICK_EVENT = 'magazine_feature_click';
export const MAGAZINE_WEB_MEDIUMS = Object.freeze({
    liveEdition: 'live_edition',
    newsstandStrip: 'newsstand_strip',
    issueEdition: 'issue_edition',
});

const KNOWN_MEDIUMS = new Set(Object.values(MAGAZINE_WEB_MEDIUMS));
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const FALLBACK_PATH = '/hub';

function cleanMedium(medium) {
    return KNOWN_MEDIUMS.has(medium) ? medium : MAGAZINE_WEB_MEDIUMS.liveEdition;
}

/** mag_<YYYY-MM> for a real issue period, mag_live when the period is unknown. */
export function magazineWebCampaign(period) {
    const p = String(period || '').trim();
    return PERIOD_RE.test(p) ? `mag_${p}` : 'mag_live';
}

function isSmarterPokerHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    return h === 'smarter.poker' || h === 'www.smarter.poker' || h.endsWith('.smarter.poker');
}

/**
 * The feature's link with magazine web attribution. Only Smarter.Poker links
 * are tagged (an outside site is returned untouched). Any utm_* already on the
 * link is replaced, so a stray print tag can never reach the web.
 */
export function tagMagazineFeatureUrl(rawUrl, { medium, period, featureId } = {}) {
    const trimmed = String(rawUrl || '').trim();
    const target = trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : /^https:\/\//i.test(trimmed) ? trimmed : FALLBACK_PATH;
    let parsed;
    try {
        parsed = new URL(target, 'https://smarter.poker');
    } catch {
        return FALLBACK_PATH;
    }
    const isAbsolute = /^https:\/\//i.test(target);
    if (isAbsolute && !isSmarterPokerHost(parsed.hostname)) return target;
    for (const key of UTM_KEYS) parsed.searchParams.delete(key);
    parsed.searchParams.set('utm_source', MAGAZINE_WEB_UTM_SOURCE);
    parsed.searchParams.set('utm_medium', cleanMedium(medium));
    parsed.searchParams.set('utm_campaign', magazineWebCampaign(period));
    const content = sanitizeUtmTag(String(featureId || ''));
    if (content) parsed.searchParams.set('utm_content', content);
    const tail = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return isAbsolute ? `${parsed.origin}${tail}` : tail;
}

/** The click event's properties: the feature and where it was clicked, nothing about the reader. */
export function magazineFeatureClickProperties({ medium, period, featureId, area, path } = {}) {
    const clean = (v, max) =>
        String(v || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, max);
    const p = String(path || '').trim();
    return {
        utm_source: MAGAZINE_WEB_UTM_SOURCE,
        medium: cleanMedium(medium),
        campaign: magazineWebCampaign(period),
        feature_id: sanitizeUtmTag(String(featureId || '')) || undefined,
        area: clean(area, 60) || undefined,
        target_path: p.startsWith('/') && !p.startsWith('//') ? p.split(/[?#]/, 1)[0].slice(0, 120) : undefined,
    };
}
