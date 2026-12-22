/**
 * Magazine sponsor pages (Dan, 2026-12-22).
 *
 * Three pages of every 48-page issue are for sale: the inside front cover
 * (p. 2), the inside back cover (p. 47) and the back cover (p. 48). Until a
 * page is sold it prints our own house ad, exactly as before. A sold page
 * prints the sponsor's copy only when its row in
 * public.magazine_sponsor_placements is APPROVED (an admin approved it, see
 * /api/news/magazine-sponsors). Drafts and withdrawn rows never print.
 *
 * A sponsored page keeps its page number and kind (the 48-page plan never
 * changes). Its call to action and its QR code both go to our own tracked
 * redirect, `${siteOrigin}/go/s/<id>` (pages/go/s/[id].js), which counts the
 * click and sends the reader on to the sponsor's https link. The page says
 * what it is: "Advertisement" and "Sponsored By {name}".
 *
 * Pure except loadApprovedSponsorPlacements and resolveSponsorClick, which
 * take their database access as an argument. Pinned by
 * __tests__/magazine-sponsors.law.test.mjs.
 */
import { normalizeIssueManifest } from './magazineSchema.mjs';

/** Slot -> the page it sells. Page numbers and kinds are the 48-page plan's own. */
export const SPONSOR_SLOTS = Object.freeze({
    inside_front: Object.freeze({ pageNumber: 2, kind: 'house_promo_spread', title: 'Inside Front Cover', paraBudget: 400 }),
    inside_back: Object.freeze({ pageNumber: 47, kind: 'cardroom_bundle_cta', title: 'Inside Back Cover', paraBudget: 350 }),
    back_cover: Object.freeze({ pageNumber: 48, kind: 'back_cover', title: 'Back Cover', paraBudget: 140 }),
});

export const SPONSOR_STATUSES = Object.freeze(['draft', 'approved', 'withdrawn']);

/** The printed headline limit (the quality gate's MAGAZINE_HEADLINE_MAX). */
export const SPONSOR_HEADLINE_PRINT_MAX = 80;
export const SPONSOR_QR_LABEL = 'Scan To Visit Our Sponsor';
export const SPONSOR_PAGE_LABEL = 'Advertisement';
export const SPONSOR_REDIRECT_PATH = '/go/s/';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERIOD_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const SENTENCE_END_RE = /[.!?]["'\u201d)\]]?$/;
const NO_ART_URL = '/api/news/email-image?fallback=1&w=960&h=540';
const MAGAZINE_ASSETS_PREFIX = '/storage/v1/object/public/magazine-assets/';

function str(v) {
    return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function clean(v) {
    return str(v).replace(/\s+/g, ' ').trim();
}

export function isSponsorUuid(value) {
    return UUID_RE.test(str(value));
}

export function sponsorSlotFor(pageNumber, kind) {
    for (const [slot, def] of Object.entries(SPONSOR_SLOTS)) {
        if (def.pageNumber === Number(pageNumber) && def.kind === kind) return slot;
    }
    return null;
}

/** Splits the sponsor's body into printed paragraphs (a blank line between them). */
export function sponsorParagraphs(body) {
    return str(body)
        .split(/\n\s*\n/)
        .map(clean)
        .filter(Boolean);
}

/**
 * True for a link a reader may be sent to: https only, a real host, no
 * user:password part, no spaces or control characters. javascript:, data:,
 * http: and relative links are refused.
 */
export function isSafeSponsorTarget(rawUrl) {
    const u = str(rawUrl);
    if (!u || u.length > 500 || /[\s\u0000-\u001f\u007f\\]/.test(u)) return false;
    if (!/^https:\/\//i.test(u)) return false;
    try {
        const parsed = new URL(u);
        if (parsed.protocol !== 'https:') return false;
        if (parsed.username || parsed.password) return false;
        const host = parsed.hostname.toLowerCase();
        if (!host || !host.includes('.') || host.endsWith('.')) return false;
        return true;
    } catch {
        return false;
    }
}

function isOwnHost(host) {
    const h = str(host).toLowerCase();
    return h === 'smarter.poker' || h.endsWith('.smarter.poker');
}

/**
 * Art we can print: a /images/ path committed to the site, or a picture we
 * host (smarter.poker or the magazine-assets storage bucket). The quality
 * gate refuses a picture loaded from anyone else's site, so a sponsor's art is
 * uploaded to magazine-assets first.
 */
export function isPrintableSponsorArt(rawUrl) {
    const u = str(rawUrl);
    if (!u || u.length > 500 || /[\s\u0000-\u001f\u007f\\]/.test(u) || u.includes('..')) return false;
    if (/^\/images\/[A-Za-z0-9/_.-]+\.(?:webp|png|jpe?g)$/i.test(u)) return true;
    if (!/^https:\/\//i.test(u)) return false;
    try {
        const parsed = new URL(u);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
        const host = parsed.hostname.toLowerCase();
        if (isOwnHost(host)) return true;
        return host.endsWith('.supabase.co') && parsed.pathname.startsWith(MAGAZINE_ASSETS_PREFIX);
    } catch {
        return false;
    }
}

function isHostedPhoto(rawUrl) {
    try {
        const parsed = new URL(str(rawUrl));
        return parsed.hostname.toLowerCase().endsWith('.supabase.co') && parsed.pathname.startsWith(MAGAZINE_ASSETS_PREFIX);
    } catch {
        return false;
    }
}

/** Our tracked link for one placement. */
export function sponsorRedirectUrl(siteOrigin, id) {
    return `${str(siteOrigin).replace(/\/+$/, '')}${SPONSOR_REDIRECT_PATH}${str(id).toLowerCase()}`;
}

/** True when a printed link is our own tracked sponsor redirect for that id. */
export function isSponsorRedirectFor(rawUrl, id) {
    try {
        const parsed = new URL(str(rawUrl));
        return (
            parsed.protocol === 'https:' &&
            isOwnHost(parsed.hostname) &&
            parsed.pathname.toLowerCase() === `${SPONSOR_REDIRECT_PATH}${str(id).toLowerCase()}` &&
            !parsed.search
        );
    } catch {
        return false;
    }
}

/**
 * Everything wrong with a placement row, as reason codes. An empty list means
 * it can print in its slot. Used by the admin route before saving or
 * approving, and by applySponsorPlacements before printing.
 */
export function validateSponsorPlacement(row) {
    const reasons = [];
    const r = row && typeof row === 'object' ? row : {};
    const slot = SPONSOR_SLOTS[r.slot];
    if (!slot) reasons.push('slot_unknown');
    if (!PERIOD_RE.test(str(r.issue_period))) reasons.push('period_invalid');
    if (r.id !== undefined && r.id !== null && !isSponsorUuid(r.id)) reasons.push('id_invalid');
    if (r.status !== undefined && !SPONSOR_STATUSES.includes(r.status)) reasons.push('status_invalid');

    const name = clean(r.sponsor_name);
    if (name.length < 2 || name.length > 80) reasons.push('sponsor_name_length');
    const headline = clean(r.headline);
    if (headline.length < 4) reasons.push('headline_too_short');
    else if (headline.length > SPONSOR_HEADLINE_PRINT_MAX) reasons.push('headline_too_long_to_print');

    const body = str(r.body);
    if (body.length > 600) reasons.push('body_too_long');
    const paragraphs = sponsorParagraphs(body);
    const bodyChars = paragraphs.reduce((s, p) => s + p.length, 0);
    if (slot && bodyChars > slot.paraBudget) reasons.push('body_too_long_for_slot');
    if (paragraphs.some((p) => !SENTENCE_END_RE.test(p))) reasons.push('body_sentence_end');

    const cta = clean(r.cta_label ?? 'Learn More');
    if (cta.length < 1 || cta.length > 40) reasons.push('cta_label_length');

    if (!isSafeSponsorTarget(r.target_url)) reasons.push('target_url_not_https');
    else {
        try {
            const t = new URL(str(r.target_url));
            if (isOwnHost(t.hostname) && t.pathname.toLowerCase().startsWith('/go/')) reasons.push('target_url_loops');
        } catch {
            /* already refused above */
        }
    }
    if (r.art_url !== undefined && r.art_url !== null && str(r.art_url) !== '' && !isPrintableSponsorArt(r.art_url)) {
        reasons.push('art_url_not_hosted');
    }
    return reasons;
}

/**
 * The row an admin's "create" saves: only the sponsor's own fields, always as
 * a draft. Status, approval, clicks and id never come from the request.
 */
export function buildSponsorDraftRow(body = {}) {
    const b = body && typeof body === 'object' ? body : {};
    const art = clean(b.art_url ?? b.artUrl);
    return {
        issue_period: clean(b.issue_period ?? b.issuePeriod),
        slot: clean(b.slot),
        sponsor_name: clean(b.sponsor_name ?? b.sponsorName),
        headline: clean(b.headline),
        body: sponsorParagraphs(b.body).join('\n\n'),
        cta_label: clean(b.cta_label ?? b.ctaLabel) || 'Learn More',
        target_url: str(b.target_url ?? b.targetUrl).trim(),
        art_url: art || null,
        status: 'draft',
    };
}

/** The page a placement prints on, built over the house page it replaces. */
function sponsoredPage(page, row, slotName, redirect) {
    const art = clean(row.art_url);
    const hasArt = Boolean(art) && isPrintableSponsorArt(art);
    const photo = hasArt && isHostedPhoto(art);
    const baseMeta = page.meta && typeof page.meta === 'object' ? { ...page.meta } : {};
    delete baseMeta.ctaVariant;
    return {
        ...page,
        runningHeader: SPONSOR_PAGE_LABEL,
        headline: clean(row.headline),
        subheadline: '',
        byline: '',
        kicker: '',
        paragraphs: sponsorParagraphs(row.body),
        items: [],
        stats: [],
        standings: [],
        spot: null,
        pullQuote: '',
        ctaLabel: clean(row.cta_label) || 'Learn More',
        ctaUrl: redirect,
        qrUrl: redirect,
        showQr: true,
        qrLabel: SPONSOR_QR_LABEL,
        imageUrl: hasArt ? art : NO_ART_URL,
        masterImageUrl: hasArt ? art : NO_ART_URL,
        imageRole: hasArt ? (photo ? 'photo' : 'art') : 'none',
        imageCaption: '',
        imageCredit: '',
        imageWidth: 0,
        // The sponsor supplies its own art and the right to print it.
        imageRights: photo ? 'licensed' : '',
        leadItemIndex: -1,
        meta: {
            ...baseMeta,
            sponsor: { id: str(row.id).toLowerCase(), name: clean(row.sponsor_name), slot: slotName },
        },
    };
}

/**
 * Prints every APPROVED, valid placement for the issue's period on its own
 * slot page. Any other page, and every unsold slot, is returned untouched
 * (the same object). Never mutates its inputs.
 *
 * @returns {{ pages: object[], applied: object[], skipped: object[] }}
 */
export function applySponsorPlacements(manifestPages, placements, { siteOrigin = 'https://smarter.poker', period = '' } = {}) {
    const pages = Array.isArray(manifestPages) ? manifestPages : [];
    const rows = (Array.isArray(placements) ? placements : []).filter((r) => r && typeof r === 'object');
    const applied = [];
    const skipped = [];
    const chosen = new Map();
    const ordered = [...rows].sort((a, b) => str(a.approved_at).localeCompare(str(b.approved_at)) || str(a.id).localeCompare(str(b.id)));
    for (const row of ordered) {
        if (row.status !== 'approved') continue;
        if (period && row.issue_period !== period) {
            skipped.push({ id: str(row.id), slot: str(row.slot), reasons: ['other_period'] });
            continue;
        }
        const reasons = validateSponsorPlacement(row);
        if (!isSponsorUuid(row.id)) reasons.push('id_invalid');
        if (reasons.length) {
            skipped.push({ id: str(row.id), slot: str(row.slot), reasons: [...new Set(reasons)] });
            continue;
        }
        if (chosen.has(row.slot)) {
            skipped.push({ id: str(row.id), slot: row.slot, reasons: ['slot_taken'] });
            continue;
        }
        chosen.set(row.slot, row);
    }

    const out = pages.map((page) => {
        const slotName = sponsorSlotFor(page?.pageNumber, page?.kind);
        const row = slotName ? chosen.get(slotName) : null;
        if (!row) return page;
        const redirect = sponsorRedirectUrl(siteOrigin, row.id);
        applied.push({ id: str(row.id).toLowerCase(), slot: slotName, pageNumber: Number(page.pageNumber), name: clean(row.sponsor_name) });
        return sponsoredPage(page, row, slotName, redirect);
    });
    for (const [slotName, row] of chosen) {
        if (!applied.some((a) => a.slot === slotName)) skipped.push({ id: str(row.id), slot: slotName, reasons: ['slot_page_missing'] });
    }
    return { pages: out, applied, skipped };
}

/**
 * The contents entry for pp. 46-47 names the cardroom program on p. 47. When
 * p. 47 is sold, the entry covers p. 46 only and names only the Weekly Wire.
 */
export function adjustTocForSponsors(toc, applied = []) {
    const list = Array.isArray(toc) ? toc : [];
    if (!applied.some((a) => a?.slot === 'inside_back')) return list;
    return list.map((entry) => {
        if (!entry || entry.kind !== 'cardroom_bundle_cta' || Number(entry.pageNumber) !== 46) return entry;
        const title = 'The Weekly Wire: Free Every Tuesday';
        const subtitle = 'Our free Tuesday email with tour results, solver spots and Kings Club schedules';
        return { ...entry, endPageNumber: 46, title, headline: title, subtitle, subheadline: subtitle };
    });
}

/**
 * The issue with its sold pages printed: applies the approved placements,
 * fits the contents entry, records what printed and what was held back at
 * meta.sponsors, and normalizes. readFailed marks a failed sponsor read so the
 * quality gate holds the issue (a paid page never silently prints a house ad).
 */
export function withSponsorPlacements(manifest, placements, { siteOrigin = 'https://smarter.poker', period = '', readFailed = false } = {}) {
    if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.pages)) return manifest;
    const { pages, applied, skipped } = readFailed
        ? { pages: manifest.pages, applied: [], skipped: [] }
        : applySponsorPlacements(manifest.pages, placements, { siteOrigin, period: period || manifest.issuePeriod });
    const baseMeta = manifest.meta && typeof manifest.meta === 'object' ? manifest.meta : {};
    return normalizeIssueManifest({
        ...manifest,
        toc: adjustTocForSponsors(manifest.toc, applied),
        meta: { ...baseMeta, sponsors: { readFailed: Boolean(readFailed), applied, skipped } },
        pages,
    });
}

/** Columns read for printing: nothing more. */
export const SPONSOR_PRINT_COLUMNS =
    'id, issue_period, slot, sponsor_name, headline, body, cta_label, target_url, art_url, status, approved_at';

/**
 * Approved placements for one issue period. Throws when the read fails, so a
 * failed read is never taken for "nothing sold".
 */
export async function loadApprovedSponsorPlacements(client, period) {
    if (!PERIOD_RE.test(str(period))) throw new Error('sponsor placements: invalid period');
    const { data, error } = await client
        .from('magazine_sponsor_placements')
        .select(SPONSOR_PRINT_COLUMNS)
        .eq('issue_period', period)
        .eq('status', 'approved')
        .limit(10);
    if (error) throw new Error(`sponsor placements read failed: ${error.message || 'unknown error'}`);
    return Array.isArray(data) ? data : [];
}

/**
 * The tracked redirect: counts one click on an APPROVED placement and returns
 * where to send the reader, or null (not a uuid, not approved, not https).
 * `rpc(name, args)` is the service-role client's rpc. Never returns a link
 * that did not come from an approved row.
 */
export async function resolveSponsorClick(id, rpc) {
    const clean_id = str(id).toLowerCase();
    if (!isSponsorUuid(clean_id) || typeof rpc !== 'function') return null;
    let result;
    try {
        result = await rpc('fn_magazine_sponsor_click', { p_id: clean_id });
    } catch {
        return null;
    }
    if (!result || result.error) return null;
    const target = Array.isArray(result.data) ? result.data[0] : result.data;
    const url = typeof target === 'string' ? target : target?.fn_magazine_sponsor_click || target?.target_url || null;
    return isSafeSponsorTarget(url) ? url : null;
}

/**
 * Quality gate rule: a sponsored page sits on one of the three slots, names
 * its sponsor, says it is an advertisement, and links only through our
 * tracked https redirect. A failed sponsor read blocks the issue.
 * Returns [{ pageNumber, code, message }].
 */
export function auditSponsorPages(manifest) {
    const problems = [];
    const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
    if (manifest?.meta?.sponsors?.readFailed === true) {
        problems.push({ pageNumber: 0, code: 'sponsor_read_failed', message: 'Sponsor pages could not be read, so sold pages may print as house ads.' });
    }
    for (const page of pages) {
        const sponsor = page?.meta?.sponsor;
        if (!sponsor) continue;
        const pn = Number(page?.pageNumber) || 0;
        const slot = sponsorSlotFor(pn, page?.kind);
        if (!slot) {
            problems.push({ pageNumber: pn, code: 'sponsor_off_slot', message: `Page ${pn} carries a sponsor but is not a page for sale.` });
            continue;
        }
        const name = clean(sponsor.name);
        if (name.length < 2) problems.push({ pageNumber: pn, code: 'sponsor_name_missing', message: `Page ${pn} sponsor has no name.` });
        if (!isSponsorUuid(sponsor.id)) problems.push({ pageNumber: pn, code: 'sponsor_id_invalid', message: `Page ${pn} sponsor has no valid placement id.` });
        if (str(page?.runningHeader) !== SPONSOR_PAGE_LABEL) {
            problems.push({ pageNumber: pn, code: 'sponsor_label_missing', message: `Page ${pn} sponsor page is not labelled as an advertisement.` });
        }
        if (!clean(page?.ctaLabel)) problems.push({ pageNumber: pn, code: 'sponsor_label_missing', message: `Page ${pn} sponsor page has no call to action.` });
        if (!isSponsorRedirectFor(page?.ctaUrl, sponsor.id) || !isSponsorRedirectFor(page?.qrUrl, sponsor.id)) {
            problems.push({ pageNumber: pn, code: 'sponsor_link', message: `Page ${pn} sponsor link does not go through the tracked https redirect.` });
        }
        if (page?.showQr !== true) problems.push({ pageNumber: pn, code: 'sponsor_qr_missing', message: `Page ${pn} sponsor page prints no QR code.` });
    }
    return problems;
}
