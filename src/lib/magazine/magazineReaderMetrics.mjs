/**
 * Reader metrics for the online magazine: how long an article takes to read,
 * and which pages readers actually stop on.
 *
 * A page view is counted once per page per visit, only after the reader has
 * stayed on it for MAGAZINE_PAGE_VIEW_DWELL_MS, so flicking through the
 * flipbook does not count every page it passes. The event goes through the
 * site's own consent-aware analytics wrapper, loaded on demand after that
 * dwell, so it never competes with the first paint of the issue.
 */

import { sendMagazineReaderCount } from './magazineReaderCounts.mjs';

export const MAGAZINE_WORDS_PER_MINUTE = 230;
export const MAGAZINE_MIN_READ_WORDS = 150;
export const MAGAZINE_PAGE_VIEW_DWELL_MS = 2000;
export const MAGAZINE_PAGE_VIEW_EVENT = 'magazine_page_view';
export const MAGAZINE_HAND_PICK_EVENT = 'magazine_hand_pick';

function words(text) {
    const clean = String(text || '').trim();
    return clean ? clean.split(/\s+/).length : 0;
}

/** Words a reader reads on one page: its body, deck and every list entry. */
export function countPageWords(page) {
    if (!page || typeof page !== 'object') return 0;
    let total = words(page.subheadline);
    for (const para of Array.isArray(page.paragraphs) ? page.paragraphs : []) total += words(para);
    for (const item of Array.isArray(page.items) ? page.items : []) {
        if (!item || typeof item !== 'object') continue;
        total += words(item.headline || item.title);
        total += words(item.summary || item.description || item.body || item.action);
    }
    return total;
}

/** Whole minutes to read a page, or 0 when it is too short to label. */
export function estimateReadMinutes(page) {
    const count = countPageWords(page);
    if (count < MAGAZINE_MIN_READ_WORDS) return 0;
    return Math.max(1, Math.round(count / MAGAZINE_WORDS_PER_MINUTE));
}

export function formatReadTime(minutes) {
    const n = Number(minutes);
    return Number.isFinite(n) && n > 0 ? `${Math.round(n)} Min Read` : '';
}

function safeLabel(value, max = 80) {
    return String(value || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
}

/** The properties sent with a page view. Nothing about the reader, only the page. */
export function magazinePageViewProperties({ issueSlug, page, view }) {
    const pageNumber = Number(page?.pageNumber);
    return {
        issue: safeLabel(issueSlug, 20),
        page_number: Number.isFinite(pageNumber) ? pageNumber : undefined,
        kind: safeLabel(page?.kind, 40),
        department: safeLabel(page?.department, 60) || undefined,
        view: view === 'reader' ? 'reader' : 'flipbook',
    };
}

/**
 * Sends one magazine event. Our own count goes first (magazineReaderCounts.mjs):
 * it is what Readers' Favorites ranks on, and it needs no analytics key. The
 * analytics wrapper, loaded on demand, still gets the event when it is set up.
 */
export function sendMagazineEvent(event, properties) {
    if (typeof window === 'undefined') return;
    sendMagazineReaderCount(event, properties);
    import('../analytics.js')
        .then(({ capture }) => {
            if (typeof capture === 'function') capture(event, properties);
        })
        .catch(() => null);
}
