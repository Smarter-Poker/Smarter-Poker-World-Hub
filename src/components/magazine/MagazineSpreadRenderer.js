/**
 * Smarter.Poker Magazine page renderer.
 *
 * Every page renders as a true 8.375in x 10.875in magazine sheet styled by
 * magazine-print.css (container query units, so a page scales like paper on a
 * phone, in the desktop flipbook and in the print proof).
 *
 * Art direction comes from finalizeMagazineIssueManifest:
 *   - page.imageRole: 'photo' | 'art' | 'spot' | 'video' | 'none'. A page with
 *     'none' prints no picture at all, so no placeholder plate ever shows.
 *   - page.showQr / page.qrLabel: a QR code prints only where the plan put one.
 *   - page.runIndex / page.runLength: opener versus continuation pages.
 */
import Link from 'next/link';
import { HELPLINE } from '../commander/ResponsibleGamingInfo';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    MAGAZINE_MASTHEAD,
    MAGAZINE_POSTAL_ADDRESS,
    MAGAZINE_SITE_URL,
    MAGAZINE_TOC_GROUPS,
    buildMagazineQrDataUri,
    formatChipsOnly,
    formatPeriodLabel,
    isMagazineFallbackImageUrl,
    magazineContinuedLabel,
    magazineScreenImageUrl,
    magazineScreenImageSrcSet,
    MAGAZINE_SCREEN_IMAGE_SIZES,
    magazinePlayerStoriesForPage,
    magazineReaderHandForPage,
    stripMagazineDashes,
} from '../../lib/magazine/magazineSchema.mjs';
import { isCommissionedCoverUrl } from '../../lib/magazine/commissionedCovers.mjs';
import { magazinePromisedItemCount } from '../../lib/magazine/magazinePromisedCount.mjs';
import { quizKeysFromPage, useMagazineQuiz } from './useMagazineQuiz';
import { MAGAZINE_HAND_PICK_EVENT, sendMagazineEvent } from '../../lib/magazine/magazineReaderMetrics.mjs';
import {
    magazineFeatureItemCtaLabel,
    magazineFeatureItemQrUrl,
    magazineFeatureItemWebHref,
} from '../../lib/magazine/magazineFeatureLinks.mjs';
import {
    MAGAZINE_FEATURE_CLICK_EVENT,
    MAGAZINE_WEB_MEDIUMS,
    magazineFeatureClickProperties,
} from '../../lib/magazine/magazineWebAttribution.mjs';

export const FALLBACK_MAGAZINE_IMAGE = '/api/news/email-image?fallback=1&w=960&h=540';

// The Smarter.Poker wordmark (silver "Smarter." and blue "Poker"), cut with a
// transparent background from the approved global header artwork the live site uses.
// The brain icon is not part of the Smarter.Poker logo and never appears in the magazine.
const WORDMARK = '/images/magazine/smarter-poker-wordmark.webp';
const LOGO_LIGHT = WORDMARK;

/**
 * Shared image error handler. A picture inside a figure is removed from the
 * layout (the page never shows a broken frame or a stand-in plate); any other
 * image swaps once to the neutral fallback. dataset.fb stops retry loops.
 */
export function handleMagazineImageError(e) {
    const el = e?.currentTarget;
    if (!el) return;
    // An optimized copy that fails falls back to the original file once before
    // the figure is given up, so an optimizer outage never blanks the issue.
    if (el.dataset.raw && !el.dataset.rawTried) {
        el.dataset.rawTried = '1';
        // The srcset would keep choosing an optimized copy, so it goes first.
        el.removeAttribute('srcset');
        el.src = el.dataset.raw;
        return;
    }
    if (el.dataset.fb) return;
    el.dataset.fb = '1';
    const figure = typeof el.closest === 'function' ? el.closest('[data-spm-figure]') : null;
    if (figure) {
        figure.style.display = 'none';
        return;
    }
    el.src = FALLBACK_MAGAZINE_IMAGE;
}

export function toInternalMagazineHref(rawUrl, fallback = '/hub/magazine') {
    const clean = String(rawUrl || '').trim();
    if (!clean) return fallback;
    if (clean.startsWith('/')) return clean;
    if (clean.startsWith(MAGAZINE_SITE_URL)) {
        const sliced = clean.slice(MAGAZINE_SITE_URL.length);
        return sliced.startsWith('/') ? sliced : `/${sliced}`;
    }
    return fallback;
}

export function formatReadableShortPath(rawUrl) {
    const clean = String(rawUrl || MAGAZINE_SITE_URL).trim();
    try {
        const parsed = clean.startsWith('http') ? new URL(clean) : new URL(clean, MAGAZINE_SITE_URL);
        const searchPart = parsed.search
            ? (() => {
                  const p = new URLSearchParams(parsed.search);
                  p.delete('utm_source');
                  p.delete('utm_medium');
                  p.delete('utm_campaign');
                  p.delete('utm_content');
                  p.delete('redirect');
                  const rest = p.toString();
                  return rest ? `?${rest}` : '';
              })()
            : '';
        // Tracking tokens (pt, ref, token, sig) are for the scanner, never for the printed label.
        const cleanSearch = (() => {
            if (!searchPart) return '';
            const p = new URLSearchParams(searchPart.slice(1));
            ['pt', 'ref', 'token', 'sig', 't', 'src', 'code'].forEach((k) => p.delete(k));
            const rest = p.toString();
            return rest ? `?${rest}` : '';
        })();
        const full = `smarter.poker${parsed.pathname === '/' ? '' : parsed.pathname}${cleanSearch}`;
        return full.length > 44 ? `${full.slice(0, 41)}...` : full;
    } catch {
        return 'smarter.poker/hub/magazine';
    }
}

// RENDERER_PURE_HELPERS_START (pure, no React or DOM; the layout law test evaluates this block)
/** Title Case for short player-facing labels (categories, tags): every word capitalized, acronyms and brand casing kept. */
export function magazineTitleCase(val) {
    const raw = String(val ?? '').trim();
    if (!raw) return '';
    return raw
        .split(/\s+/)
        .map((w) => {
            if (/[A-Z]/.test(w.slice(1)) || /\d/.test(w) || /\./.test(w)) return w;
            const lower = w.toLowerCase();
            return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join(' ');
}

/** "1 Reader Vote" / "1,204 Reader Votes". */
export function magazineReaderVotesLabel(total) {
    const n = Math.max(0, Math.round(Number(total) || 0));
    return `${n.toLocaleString('en-US')} Reader ${n === 1 ? 'Vote' : 'Votes'}`;
}

/** The verdict label sits under the big percentage, so a leading "74%" in the label is dropped. */
export function magazineVerdictLabel(label, pct) {
    const clean = String(label ?? '').trim();
    if (!clean) return 'Solver Frequency';
    const stripped = clean.replace(/^\s*\d{1,3}(?:\.\d+)?\s*%\s*(?:of the time\s*)?[:,;]?\s*/i, '');
    if (pct == null || stripped === clean) return clean;
    return stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : 'Solver Frequency';
}

/** Contents entries read in page order inside each group. Entries with no page number go last. */
export function sortMagazineTocEntries(list) {
    return (Array.isArray(list) ? list : [])
        .map((it, idx) => ({ it, idx, n: Number(it?.pageNumber) || Number.POSITIVE_INFINITY }))
        .sort((a, b) => a.n - b.n || a.idx - b.idx)
        .map((x) => x.it);
}

// RENDERER_PURE_HELPERS_END

function cleanText(val, fallback = '') {
    const out = stripMagazineDashes(val ?? '');
    return out || fallback;
}

function formatSafeChips(item) {
    if (typeof item === 'number') return formatChipsOnly(item);
    if (item && typeof item === 'object') {
        const rawNum =
            item.prizePoolChips ??
            item.prizeChips ??
            item.prize_chips ??
            item.prize_pool ??
            item.prizePool ??
            item.chips ??
            item.guaranteed_prize ??
            item.amount;
        if (Number.isFinite(Number(rawNum)) && Number(rawNum) > 0) {
            return formatChipsOnly(Number(rawNum));
        }
        const rawLabel = String(item.prizePoolLabel || item.prizeLabel || item.prize || item.value || '')
            .replace(/\$/g, '')
            .trim();
        if (rawLabel) {
            return /chips/i.test(rawLabel) ? stripMagazineDashes(rawLabel) : `${stripMagazineDashes(rawLabel)} Chips`;
        }
        return '0 Chips';
    }
    const parsed = Number(String(item || '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(parsed) && parsed > 0 ? formatChipsOnly(parsed) : '0 Chips';
}

function normKey(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

/** A deck that only repeats the opening paragraph is dropped (it would print twice). */
export function deckEchoesCopy(deck, paragraphs = []) {
    const d = normKey(deck);
    if (!d) return true;
    const first = normKey(paragraphs[0]);
    if (!first) return false;
    return first.startsWith(d.slice(0, Math.min(d.length, 80))) || d.startsWith(first.slice(0, 80));
}

function firstSentence(text, max = 170) {
    const clean = cleanText(text);
    if (clean.length <= max) return clean;
    const cut = clean.split(/(?<=[.!?])\s+/)[0] || clean;
    return cut.length <= max ? cut : `${cut.slice(0, max - 3).replace(/\s+\S*$/, '')}...`;
}

function stripContinued(headline) {
    return cleanText(headline).replace(/\s*\(continued\)\s*$/i, '');
}

function isPrint(mode) {
    return mode === 'print';
}

function pagePicture(page, mode) {
    if (!page || page.imageRole === 'none') return '';
    const url = isPrint(mode) ? page.masterImageUrl || page.imageUrl : page.imageUrl;
    if (!url || isMagazineFallbackImageUrl(url)) return '';
    return url;
}

function itemPicture(item, mode) {
    const url = isPrint(mode) ? item?.masterImageUrl || item?.imageUrl : item?.imageUrl;
    if (!url || isMagazineFallbackImageUrl(url)) return '';
    return url;
}

function isRedCard(card) {
    return /[♥♦]|[hd]$/i.test(String(card || ''));
}

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

function MagImg({ src, alt = '', className, mode, style, width = 1200, height = 800, priority = false }) {
    // Screen pages show the optimized AVIF or WebP copy; print keeps the master file.
    const shown = isPrint(mode) ? src : magazineScreenImageUrl(src);
    // Screen pages offer 640, 828 and 1200 wide copies so a phone fetches the
    // size it draws; print has no srcSet and keeps the master file.
    const srcSet = isPrint(mode) ? undefined : magazineScreenImageSrcSet(src);
    return (
        <img
            src={shown}
            srcSet={srcSet}
            sizes={srcSet ? MAGAZINE_SCREEN_IMAGE_SIZES : undefined}
            data-raw={shown !== src ? src : undefined}
            fetchPriority={priority && !isPrint(mode) ? 'high' : undefined}
            alt={alt}
            width={width}
            height={height}
            className={className}
            style={style}
            onError={handleMagazineImageError}
            // The flipbook mounts only the spread on screen (neighbours are
            // preloaded by the page), so every mounted picture is wanted now.
            loading="eager"
            decoding="async"
        />
    );
}

/** Internal links stay in the app; external sources open in a new tab; print renders plain text. */
function MagLink({ href, mode, className, children }) {
    const raw = String(href || '').trim();
    if (!raw || isPrint(mode)) return <span className={className}>{children}</span>;
    const internal = toInternalMagazineHref(raw, '');
    if (internal && internal.startsWith('/go/s/')) {
        // A sponsor's tracked link: a full page load, so the server counts the
        // click and sends the reader on (never a client-side route change).
        return (
            <a href={internal} className={className} rel="sponsored noopener">
                {children}
            </a>
        );
    }
    if (internal) {
        return (
            <Link href={internal} className={className}>
                {children}
            </Link>
        );
    }
    if (/^https:\/\//i.test(raw)) {
        return (
            <a href={raw} className={className} target="_blank" rel="noopener noreferrer">
                {children}
            </a>
        );
    }
    return <span className={className}>{children}</span>;
}

function ratioNumber(ratio) {
    const [w, h] = String(ratio || '').split('/').map((v) => Number(v.trim()));
    return w > 0 && h > 0 ? Number((w / h).toFixed(4)) : undefined;
}

/**
 * The printed credit for a page's photo: the vault's byline when art direction
 * recorded one, otherwise the source of the story the picture came from. House
 * art and strategy cards are ours and carry none (benchmark rule 16).
 */
export function photoCredit(page, fallbackSource = '') {
    const role = page?.imageRole;
    if (role === 'art' || role === 'spot' || role === 'none') return '';
    const who = cleanText(page?.imageCredit) || cleanText(fallbackSource);
    if (!who) return '';
    return `${role === 'video' ? 'Video' : 'Photo'}: ${who}`;
}

function Figure({ src, alt, caption, credit, mode, ratio = '3 / 2', contain = false, flex, fill = false, play = false, href, optional, side = false }) {
    if (!src) return null;
    // fill: the figure takes whatever height the page has left and, through a
    // container query in magazine-print.css, drops out entirely when that space
    // is too shallow to show the art, so a crowded page never prints a sliver.
    const fixedShape = !flex && !fill;
    const frame = (
        <div
            className={`spm-figure__frame${contain ? ' spm-figure__frame--contain' : ''}`}
            style={flex ? { flex: '1 1 auto', minHeight: 0 } : fill ? undefined : { aspectRatio: ratio }}
            data-spm-ratio={fixedShape ? ratioNumber(ratio) : undefined}
        >
            <MagImg src={src} alt={alt || caption || ''} mode={mode} />
            {play ? <span className="spm-play" aria-hidden="true" /> : null}
        </div>
    );
    return (
        <figure
            className={`spm-figure${fill ? ' spm-figure--fill' : ''}${side && !fill && !flex ? ' spm-figure--side' : ''}`}
            data-spm-figure="1"
            data-spm-optional={optional ? String(optional) : undefined}
            style={flex ? { flex, minHeight: '18cqw', display: 'flex', flexDirection: 'column' } : undefined}
        >
            {href && !isPrint(mode) ? (
                <MagLink href={href} mode={mode} className="spm-figure__link">
                    {frame}
                </MagLink>
            ) : (
                frame
            )}
            {caption || credit ? (
                <figcaption className="spm-caption">
                    {credit ? <b>{credit}</b> : null}
                    {credit && caption ? ' ' : null}
                    {caption}
                </figcaption>
            ) : null}
        </figure>
    );
}

function QrBlock({ page, mode }) {
    if (!page?.showQr) return null;
    const target = page.qrUrl || page.ctaUrl;
    if (!target) return null;
    const label = cleanText(page.qrLabel, 'Scan To Open On Smarter.Poker');
    const path = formatReadableShortPath(target);
    return (
        <div className="spm-qr">
            <MagImg src={buildMagazineQrDataUri(target, 240)} alt={label} mode={mode} />
            <div>
                <div className="spm-qr__label">{label}</div>
                <MagLink href={page.ctaUrl || target} mode={mode} className="spm-qr__path">
                    {path}
                </MagLink>
            </div>
        </div>
    );
}

function Stats({ stats, cols = 3 }) {
    const list = (Array.isArray(stats) ? stats : []).filter((s) => s && (s.value || s.label));
    if (!list.length) return null;
    return (
        <div className="spm-stats" style={{ gridTemplateColumns: `repeat(${Math.min(cols, list.length)}, 1fr)` }}>
            {list.map((s, i) => (
                <div key={`${s.label}-${i}`}>
                    <div className="spm-stat__value">{cleanText(s.value)}</div>
                    <div className="spm-stat__label">{cleanText(s.label)}</div>
                    {s.detail ? <div className="spm-stat__detail">{cleanText(s.detail)}</div> : null}
                </div>
            ))}
        </div>
    );
}

/** Copy shorter than this cannot split across two columns (orphans and widows keep
 *  two lines together), so it runs as one column at a readable measure instead. */
export const MAGAZINE_TWO_COLUMN_MIN_CHARS = 280;

function Copy({ paragraphs, dropcap = false, cols = false, endmark = false, style }) {
    const list = (Array.isArray(paragraphs) ? paragraphs : []).map((p) => cleanText(p)).filter(Boolean);
    if (!list.length) return null;
    const short = cols && list.join(' ').length < MAGAZINE_TWO_COLUMN_MIN_CHARS;
    const layout = cols ? (short ? ' spm-copy--measure' : ' spm-copy--cols') : '';
    return (
        <div className={`spm-copy${layout}${dropcap ? ' spm-copy--dropcap' : ''}`} style={style}>
            {list.map((p, i) => (
                <p key={i}>
                    {p}
                    {endmark && i === list.length - 1 ? (
                        <span className="spm-endmark" aria-hidden="true">
                            {'■'}
                        </span>
                    ) : null}
                </p>
            ))}
        </div>
    );
}

function PullQuote({ text }) {
    const clean = cleanText(text);
    if (!clean) return null;
    // A pull quote repeats the copy, so it is the first block a crowded page gives up.
    return (
        <blockquote className="spm-pullquote" data-spm-optional="6">
            {clean}
        </blockquote>
    );
}

function Byline({ byline, label = 'By' }) {
    const clean = cleanText(byline);
    if (!clean) return null;
    return (
        <div className="spm-byline">
            {label ? `${label} ` : ''}
            <span>{clean}</span>
        </div>
    );
}

function Folio({ page, issueMeta }) {
    const num = Number(page?.pageNumber || 1);
    const period = issueMeta?.periodLabel || formatPeriodLabel(issueMeta?.issuePeriod);
    const brand = `${MAGAZINE_MASTHEAD} • ${period}`;
    const even = num % 2 === 0;
    return (
        <footer className="spm-folio">
            {even ? <span className="spm-folio__num">{num}</span> : <span className="spm-folio__brand">{brand}</span>}
            {even ? <span className="spm-folio__brand">{brand}</span> : <span className="spm-folio__num">{num}</span>}
        </footer>
    );
}

/** Standard interior page: navy running head with the logo, editorial body, folio. */
function Frame({ page, issueMeta, mode, section, fitMin, children }) {
    const label = cleanText(section || page?.department, MAGAZINE_MASTHEAD);
    return (
        <div className="spm-frame">
            <header className="spm-runhead">
                <MagImg src={LOGO_LIGHT} alt="" className="spm-runhead__logo" mode={mode} />
                <span className="spm-runhead__section">{label}</span>
            </header>
            <div className="spm-body" data-spm-fit-min={fitMin ? String(fitMin) : undefined}>
                {children}
            </div>
            <Folio page={page} issueMeta={issueMeta} />
        </div>
    );
}

function SectionHead({ kicker, headline, deck, size = '', byline, bylineLabel }) {
    return (
        <div className="spm-head">
            {kicker ? <div className="spm-kicker">{cleanText(kicker)}</div> : null}
            {headline ? <h2 className={`spm-headline${size ? ` spm-headline--${size}` : ''}`}>{cleanText(headline)}</h2> : null}
            {deck ? <p className="spm-deck">{cleanText(deck)}</p> : null}
            {byline ? <Byline byline={byline} label={bylineLabel} /> : null}
        </div>
    );
}

/**
 * The web edition's button into one feature (New On Smarter.Poker). The link
 * carries web attribution (magazine_web, issue_edition), never the print QR
 * source, and a click is counted once.
 */
function FeatureButton({ link }) {
    const onClick = () =>
        sendMagazineEvent(
            MAGAZINE_FEATURE_CLICK_EVENT,
            magazineFeatureClickProperties({
                medium: MAGAZINE_WEB_MEDIUMS.issueEdition,
                period: link.period,
                featureId: link.featureId,
                area: link.area,
                path: link.href,
            })
        );
    return (
        <Link href={link.href} className="sd-button sd-primary spm-feature-cta" onClick={onClick} data-magazine-feature-link="issue_edition">
            {link.label}
        </Link>
    );
}

/** The printed entry QR (at least 0.6 in, so a phone scans it) beside a New On Smarter.Poker entry. */
function FeatureQr({ link, mode }) {
    return (
        <div className="spm-brief__qr" data-magazine-item-qr="1">
            <MagImg src={buildMagazineQrDataUri(link.qrUrl, 240)} alt={link.label} mode={mode} />
        </div>
    );
}

function Briefs({ items, mode, grid = false, fill = false, keep = 0 }) {
    if (!items.length) return null;
    const kept = Math.min(Math.max(0, keep), items.length);
    return (
        <div
            className={[grid ? 'spm-grid-2' : '', fill ? 'spm-dir-fill' : '', kept && !fill ? 'spm-stack--keep' : ''].filter(Boolean).join(' ') || undefined}
        >
            {items.map((it, i) => {
                const thumb = itemPicture(it, mode);
                const source = cleanText(it.sourceName || it.byline);
                // A thumbnail is the source's own picture, so the credit says so (benchmark rule 16).
                const meta = [it.duration, magazineTitleCase(it.category), source ? (thumb ? `Story And Photo: ${source}` : source) : '']
                    .filter(Boolean)
                    .map((v) => cleanText(v));
                // A feature entry (New On Smarter.Poker): a button on the web, a QR
                // code and its short address in print. Neither when it has no player page.
                const link = it.featureLink || null;
                const printQr = isPrint(mode) && link?.qrUrl ? link : null;
                const webCta = !isPrint(mode) && link?.href ? link : null;
                return (
                    <article
                        key={i}
                        className={`spm-brief${thumb ? '' : ' spm-brief--noimg'}${printQr ? ' spm-brief--qr' : ''}`}
                        data-spm-optional={i > 0 && i >= kept ? String(10 + i) : undefined}
                    >
                        {thumb ? (
                            <div className="spm-brief__thumb" data-spm-figure="1">
                                <MagImg src={thumb} alt="" mode={mode} />
                            </div>
                        ) : null}
                        <div>
                            {it.badge ? <div className="spm-kicker spm-kicker--sm">{cleanText(it.badge)}</div> : null}
                            <h3 className="spm-brief__title">
                                <MagLink href={it.url} mode={mode}>
                                    {cleanText(it.headline || it.title)}
                                </MagLink>
                            </h3>
                            {it.summary ? <p className="spm-brief__text">{cleanText(it.summary)}</p> : null}
                            {meta.length ? <div className="spm-brief__source">{meta.join(' • ')}</div> : null}
                            {printQr ? <div className="spm-brief__path">{formatReadableShortPath(printQr.qrUrl)}</div> : null}
                            {webCta ? <FeatureButton link={webCta} /> : null}
                        </div>
                        {printQr ? <FeatureQr link={printQr} mode={mode} /> : null}
                    </article>
                );
            })}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Page layouts                                                        */
/* ------------------------------------------------------------------ */

const COVER_LINE_LABELS = [
    [/\b(poy|player of the year)\b/i, 'Player Of The Year'],
    [/\bkings club\b/i, 'Kings Club'],
    [/\bstrategy\b|\bsolver\b|\bgto\b/i, 'The Strategy Lab'],
    [/\bseries\b|\btour\b|\bradar\b/i, 'Live Series'],
    [/\bquiz\b|\btest\b/i, 'The Test'],
];

export function parseCoverLine(raw) {
    const text = cleanText(raw);
    const pageMatch = /\(p\.?\s*(\d+)\)\s*$/i.exec(text);
    const body = text.replace(/\s*\(p\.?\s*\d+\)\s*$/i, '');
    const label = (COVER_LINE_LABELS.find(([re]) => re.test(body)) || [null, 'Inside This Issue'])[1];
    const colon = body.indexOf(':');
    const line = colon > 0 && colon < 48 ? body.slice(colon + 1).trim() : body;
    return { label, line: line || body, pageNumber: pageMatch ? Number(pageMatch[1]) : null };
}

/** Cover lines are read in a glance, so none runs past ten words (benchmark rule 1). */
export const COVER_LEAD_MAX_WORDS = 10;

/**
 * A cover lead over ten words splits at its colon (or, failing that, its first
 * comma) into a short lead and a strap set beneath it, the way a newsstand
 * cover runs "Cherokee Closes The 2026 Circuit" over "18 Rings And A $1.5M
 * Main Event". A long lead with no break is left whole rather than cut.
 */
export function splitCoverLead(raw) {
    const text = cleanText(raw);
    const words = (t) => t.split(/\s+/).filter(Boolean).length;
    if (words(text) <= COVER_LEAD_MAX_WORDS) return { lead: text, strap: '' };
    for (const mark of [':', ',']) {
        const at = text.indexOf(mark);
        if (at <= 0) continue;
        const lead = text.slice(0, at).trim();
        const strap = text.slice(at + 1).trim();
        if (lead && strap && words(lead) <= COVER_LEAD_MAX_WORDS) return { lead, strap };
    }
    return { lead: text, strap: '' };
}

function FrontCoverLayout({ page, issueMeta, mode, onSelectPage }) {
    const fromIssue = issueMeta?.coverImageUrl && !isMagazineFallbackImageUrl(issueMeta.coverImageUrl) ? issueMeta.coverImageUrl : '';
    const hero = pagePicture(page, mode) || fromIssue;
    const rawLines =
        Array.isArray(page?.meta?.coverLines) && page.meta.coverLines.length
            ? page.meta.coverLines
            : Array.isArray(issueMeta?.coverLines)
              ? issueMeta.coverLines
              : [];
    const lines = rawLines.slice(0, 3).map(parseCoverLine);
    const vol = issueMeta?.volumeNumber || page?.meta?.volumeNumber || 1;
    const iss = issueMeta?.issueNumber || page?.meta?.issueNumber || 1;
    const period = issueMeta?.periodLabel || formatPeriodLabel(issueMeta?.issuePeriod);
    const headline = cleanText(page?.headline || issueMeta?.coverHeadline, 'Inside The Month In Poker');
    const { lead: coverLead, strap: coverStrap } = splitCoverLead(headline);
    const deck = firstSentence(issueMeta?.coverSubheadline || page?.subheadline || page?.paragraphs?.[0] || '', 150);
    const canJump = !isPrint(mode) && typeof onSelectPage === 'function';

    // A commissioned cover is a finished page: its logo, headline and lines are in the art,
    // so nothing is drawn over it. On screen each printed line still opens its page.
    if (hero && isCommissionedCoverUrl(hero)) {
        const picked = page?.meta?.commissionedCover || {};
        const spots = canJump && Array.isArray(picked.lines) ? picked.lines : [];
        return (
            <>
                <div className="spm-bleed" data-spm-figure="1">
                    <MagImg src={hero} alt={cleanText(picked.alt) || headline} mode={mode} width={1200} height={1548} priority />
                </div>
                {spots.length ? (
                    <div className="spm-cover-spots">
                        {spots.map((l) => (
                            <button
                                type="button"
                                key={l.pageNumber}
                                className="spm-cover-spot"
                                aria-label={`${l.label}: ${l.line}, page ${l.pageNumber}`}
                                onClick={() => onSelectPage(l.pageNumber)}
                            />
                        ))}
                    </div>
                ) : null}
            </>
        );
    }

    return (
        <>
            {hero ? (
                <div className="spm-bleed" data-spm-figure="1">
                    <MagImg src={hero} alt={headline} mode={mode} priority />
                </div>
            ) : null}
            <div className="spm-shade-top" />
            <div className="spm-shade-bottom" />
            <div className="spm-masthead">
                <div className="spm-masthead__mark">
                    <MagImg src={WORDMARK} alt={MAGAZINE_MASTHEAD} className="spm-masthead__wordmark" width={420} height={64} mode={mode} />
                </div>
                <div className="spm-masthead__strip">
                    <b>Magazine</b>
                    <span>{`Vol. ${vol} • No. ${iss}`}</span>
                    <span>{period}</span>
                </div>
            </div>
            {lines.length ? (
                <div className="spm-coverlines">
                    {lines.map((l, i) => {
                        const content = (
                            <>
                                <span className="spm-coverline__label">{l.label}</span>
                                <span className="spm-coverline__text">
                                    {l.line}
                                    {l.pageNumber ? <span className="spm-coverline__page">{`\u00a0p.\u00a0${l.pageNumber}`}</span> : null}
                                </span>
                            </>
                        );
                        return canJump && l.pageNumber ? (
                            <button type="button" key={i} className="spm-coverline spm-coverline--button" onClick={() => onSelectPage(l.pageNumber)}>
                                {content}
                            </button>
                        ) : (
                            <div key={i} className="spm-coverline">
                                {content}
                            </div>
                        );
                    })}
                </div>
            ) : null}
            <div className="spm-cover-story">
                <div className="spm-kicker">Cover Story</div>
                <h2 className="spm-headline spm-headline--xl">{coverLead}</h2>
                {coverStrap ? <p className="spm-cover-strap">{coverStrap}</p> : null}
                {deck ? <p className="spm-deck">{deck}</p> : null}
            </div>
            <div className="spm-cover-foot">
                <span>Smarter.Poker</span>
                <span>{issueMeta?.periodLabel || formatPeriodLabel(issueMeta?.issuePeriod) || 'The Poker Magazine'}</span>
            </div>
        </>
    );
}

/** House ads: Kings Club offer (p2), Weekly Wire and cardroom bundles (pp42 to 43). */
/** The sponsor of a sold page (sponsorPlacements.mjs), or null for our own page. */
function pageSponsor(page) {
    const s = page?.meta?.sponsor;
    const name = s && typeof s === 'object' ? cleanText(s.name) : '';
    return name ? { name } : null;
}

function AdLayout({ page, mode }) {
    const art = pagePicture(page, mode);
    const sponsor = pageSponsor(page);
    const isBundle = page?.kind === 'cardroom_bundle_cta';
    const href = isBundle ? page?.ctaUrl || '/hub/magazine/poker-rooms' : page?.ctaUrl || '/auth/signup';
    const items = (Array.isArray(page?.items) ? page.items : []).filter((it) => it && (it.title || it.headline));
    const badge = isBundle ? (/wire/i.test(href) ? 'Free Every Tuesday' : 'Cardroom Program') : 'Members Offer';

    return (
        <div className="spm-ad">
            {sponsor ? (
                <div className="spm-ad__label">{`Advertisement • Sponsored By ${sponsor.name}`}</div>
            ) : (
                <div className="spm-ad__label">Advertisement</div>
            )}
            {art ? (
                <div className="spm-ad__art" data-spm-figure="1">
                    <MagImg src={art} alt={cleanText(page?.headline)} mode={mode} />
                    <div className="spm-ad__fade" />
                </div>
            ) : null}
            <div className={`spm-ad__body${art ? '' : ' spm-ad__body--noart'}`}>
                {sponsor ? (
                    <div className="spm-ad__top">
                        <span className="spm-ad__sponsor">{sponsor.name}</span>
                        <span className="spm-ad__badge">Sponsored</span>
                    </div>
                ) : (
                    <div className="spm-ad__top">
                        <MagImg src={LOGO_LIGHT} alt={MAGAZINE_MASTHEAD} className="spm-ad__logo" mode={mode} />
                        <span className="spm-ad__badge">{badge}</span>
                    </div>
                )}
                <h2 className="spm-headline spm-headline--md">{cleanText(page?.headline)}</h2>
                {page?.subheadline ? <p className="spm-deck">{cleanText(page.subheadline)}</p> : null}
                {items.length ? (
                    <ul className="spm-ad__list">
                        {items.slice(0, 4).map((it, i) => (
                            <li key={i}>
                                <div>
                                    <b>{cleanText(it.title || it.headline)}</b>
                                    {cleanText(it.summary)}
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : null}
                <Stats stats={page?.stats} cols={3} />
                {!items.length ? <Copy paragraphs={page?.paragraphs} /> : null}
                <div className="spm-ad__action">
                    {page?.ctaLabel && !(isPrint(mode) && page?.showQr) ? (
                        <MagLink href={href} mode={mode} className="spm-cta">
                            {cleanText(page.ctaLabel)}
                        </MagLink>
                    ) : null}
                    <QrBlock page={page} mode={mode} />
                </div>
                <p className="spm-ad__responsible">
                    {`Play Responsibly. Free, Confidential Help Around The Clock: ${HELPLINE.name}, ${HELPLINE.phone}.`}
                </p>
            </div>
        </div>
    );
}

function EditorFirstHandLayout({ page, issueMeta, mode }) {
    const art = pagePicture(page, mode);
    const masthead = (Array.isArray(page?.items) ? page.items : []).filter((it) => it?.name);
    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="First Hand">
            <Figure src={art} mode={mode} ratio="16 / 5" alt="" />
            <SectionHead kicker="From The Editor" headline={page?.headline} size="md" />
            <div className="spm-split">
                <div className="spm-stack">
                    <Copy paragraphs={page?.paragraphs} dropcap />
                    <PullQuote text={page?.pullQuote} />
                    <Byline byline={page?.byline || 'The Smarter.Poker Editorial Desk'} label="" />
                </div>
                <div className="spm-stack">
                    {masthead.length ? (
                        <div className="spm-box" data-spm-optional="2">
                            <div className="spm-box__title">Masthead</div>
                            {masthead.map((m, i) => (
                                <div key={i} className="spm-masthead-row">
                                    <div className="spm-brief__title">{cleanText(m.name)}</div>
                                    <div className="spm-brief__source">{cleanText(m.role)}</div>
                                </div>
                            ))}
                        </div>
                    ) : null}
                    {Array.isArray(page?.stats) && page.stats.length ? (
                        <div className="spm-box" data-spm-optional="4">
                            <div className="spm-box__title">This Issue By The Numbers</div>
                            <Stats stats={page.stats} cols={2} />
                        </div>
                    ) : null}
                    <div className="spm-caption">{`${MAGAZINE_MASTHEAD}, ${MAGAZINE_POSTAL_ADDRESS}`}</div>
                </div>
            </div>
        </Frame>
    );
}

function TocSpreadLayout({ page, issueMeta, mode, onSelectPage }) {
    const isLeft = page?.kind === 'toc_left';
    const rawItems =
        Array.isArray(page?.items) && page.items.length
            ? page.items
            : (issueMeta?.toc || []).filter((_, idx) => (isLeft ? idx % 2 === 0 : idx % 2 === 1));
    const grouped = MAGAZINE_TOC_GROUPS.map((grp) => ({
        ...grp,
        entries: sortMagazineTocEntries(rawItems.filter((it) => (it?.tocGroup || it?.group || 'departments') === grp.key)),
    })).filter((g) => g.entries.length);
    // Groups on one page read in page order too, so Strategy Lab (26) never follows Departments (38).
    const firstPage = (g) => Number(g.entries.find((e) => Number(e?.pageNumber))?.pageNumber) || Infinity;
    grouped.sort((a, b) => firstPage(a) - firstPage(b));
    const groups = grouped.length ? grouped : [{ key: 'all', label: 'In This Issue', entries: sortMagazineTocEntries(rawItems) }];
    const art = pagePicture(page, mode);
    const canJump = !isPrint(mode) && typeof onSelectPage === 'function';
    const period = issueMeta?.periodLabel || formatPeriodLabel(issueMeta?.issuePeriod);

    const entry = (it, i) => {
        const num = Number(it?.pageNumber) || null;
        const inner = (
            <>
                <span className="spm-toc-entry__num">{num || ''}</span>
                <span>
                    <span className="spm-toc-entry__title">{cleanText(it?.title || it?.headline)}</span>
                    {it?.subtitle || it?.subheadline ? (
                        <span className="spm-toc-entry__sub">{cleanText(it.subtitle || it.subheadline)}</span>
                    ) : null}
                </span>
            </>
        );
        return canJump && num ? (
            <button type="button" key={i} className="spm-toc-entry" onClick={() => onSelectPage(num)}>
                {inner}
            </button>
        ) : (
            <div key={i} className="spm-toc-entry spm-toc-entry--static">
                {inner}
            </div>
        );
    };

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="Contents" fitMin={0.72}>
            {isLeft ? (
                <div className="spm-toc-title">
                    <h2 className="spm-headline spm-headline--xl">Contents</h2>
                    <span className="spm-kicker">{period}</span>
                </div>
            ) : null}
            {/* The contents list comes first: the picture is the first thing a crowded page drops. */}
            {isLeft ? <Figure src={art} caption={page?.imageCaption} credit={photoCredit(page)} mode={mode} flex="1 1 auto" optional={20} /> : null}
            <div className="spm-stack">
                {groups.map((g) => (
                    <section key={g.key} className="spm-toc-group">
                        <div className="spm-toc-group__title">{g.label}</div>
                        {g.entries.map(entry)}
                    </section>
                ))}
            </div>
            {!isLeft ? <Figure src={art} caption={page?.imageCaption} credit={photoCredit(page)} mode={mode} flex="1 1 auto" optional={20} /> : null}
        </Frame>
    );
}

/**
 * A full-width figure is about 630 CSS px wide on a 700 px desktop page, so a
 * photo needs 1260 px to stay sharp on a 2x screen (benchmark rule 17). A
 * smaller one runs beside its story at half width instead of being stretched.
 */
export const MAGAZINE_SHARP_PHOTO_WIDTH = 1260;

export function isLowResolutionPhoto(page) {
    const w = Number(page?.imageWidth || 0);
    return w > 0 && w < MAGAZINE_SHARP_PHOTO_WIDTH;
}

function NewsRailLayout({ page, issueMeta, mode }) {
    const items = (Array.isArray(page?.items) ? page.items : []).filter((it) => it && (it.headline || it.title));
    const art = pagePicture(page, mode);
    const leadIdx =
        Number.isInteger(page?.leadItemIndex) && page.leadItemIndex >= 0 && page.leadItemIndex < items.length
            ? page.leadItemIndex
            : 0;
    const lead = items[leadIdx];
    const rest = items.filter((_, i) => i !== leadIdx);
    const isOpener = !page?.runIndex;
    const isFinalTable = page?.kind === 'final_table_live';
    const section = isFinalTable ? 'Final Table' : 'The Rail';
    const leadHeadline = cleanText(lead?.headline || lead?.title);
    const leadSource = cleanText(lead?.sourceName || lead?.byline);
    // The caption names the picture; when the picture belongs to the lead story the headline already does.
    const caption = normKey(page?.imageCaption) === normKey(leadHeadline) ? '' : cleanText(page?.imageCaption);
    // Art direction captions the lead photo with the story's first sentence, so the
    // story copy below picks up after it rather than printing it twice.
    const leadSummary = cleanText(lead?.summary);
    const leadCopy = caption && leadSummary.startsWith(caption) ? leadSummary.slice(caption.length).trim() : leadSummary;
    const sideLead = Boolean(lead && art && isLowResolutionPhoto(page));

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section={section}>
            {isOpener ? (
                <SectionHead kicker={section} headline={page?.headline} size="md" deck={page?.subheadline} />
            ) : (
                <div className="spm-continued">{magazineContinuedLabel(section, cleanText(page?.headline))}</div>
            )}
            {sideLead ? (
                <article className="spm-lead-side">
                    <Figure src={art} mode={mode} ratio="4 / 3" caption={caption} credit={photoCredit(page, leadSource)} href={lead.url} />
                    <div className="spm-stack spm-stack--tight">
                        <h3 className="spm-headline spm-headline--md">
                            <MagLink href={lead.url} mode={mode}>
                                {leadHeadline}
                            </MagLink>
                        </h3>
                        <Copy paragraphs={[leadCopy]} />
                        {leadSource ? <div className="spm-brief__source">{`Story: ${leadSource}`}</div> : null}
                    </div>
                </article>
            ) : lead ? (
                <article className="spm-stack spm-stack--tight">
                    <Figure
                        src={art}
                        mode={mode}
                        ratio={isOpener ? '16 / 8' : '16 / 9'}
                        caption={caption}
                        credit={photoCredit(page, art ? leadSource : '')}
                        href={lead.url}
                    />
                    <h3 className="spm-headline spm-headline--md">
                        <MagLink href={lead.url} mode={mode}>
                            {leadHeadline}
                        </MagLink>
                    </h3>
                    <Copy paragraphs={[leadCopy]} cols />
                    {leadSource ? <div className="spm-brief__source">{`Story: ${leadSource}`}</div> : null}
                </article>
            ) : null}
            {/* Beside its photo the lead story is shorter, so the briefs below share the room left. */}
            <Briefs items={rest} mode={mode} fill={sideLead} />
        </Frame>
    );
}

function CaptureTheMomentLayout({ page, mode }) {
    const photo = pagePicture(page, mode);
    const isLeft = page?.kind === 'capture_the_moment_left';
    const num = Number(page?.pageNumber || 0);
    const caption = cleanText(page?.imageCaption);
    const credit = photo ? photoCredit(page) : '';
    return (
        <>
            {photo ? (
                <div className="spm-bleed" data-spm-figure="1">
                    <MagImg src={photo} alt={caption || cleanText(page?.headline)} mode={mode} />
                </div>
            ) : null}
            <div className="spm-shade-top" style={{ height: '22%' }} />
            <div className="spm-shade-bottom" style={{ height: '66%' }} />
            <div className="spm-overlay-head">
                <MagImg src={LOGO_LIGHT} alt="" className="spm-runhead__logo" mode={mode} />
                <span className="spm-kicker">Capture The Moment</span>
            </div>
            <div className="spm-overlay-story">
                {isLeft ? <PullQuote text={page?.pullQuote} /> : null}
                <h2 className={`spm-headline ${isLeft ? 'spm-headline--opener' : 'spm-headline--md'}`}>{cleanText(page?.headline)}</h2>
                <Copy paragraphs={page?.paragraphs} />
                {credit || (caption && normKey(caption) !== normKey(page?.headline)) ? (
                    <div className="spm-caption">
                        {credit ? <b>{credit}</b> : null}
                        {credit && caption && normKey(caption) !== normKey(page?.headline) ? ' ' : null}
                        {normKey(caption) !== normKey(page?.headline) ? caption : null}
                    </div>
                ) : null}
            </div>
            <div className="spm-cover-foot">
                <span>{num % 2 === 0 ? num : MAGAZINE_MASTHEAD}</span>
                <span>{num % 2 === 0 ? MAGAZINE_MASTHEAD : num}</span>
            </div>
        </>
    );
}

const FEATURE_KICKERS = {
    cover_feature: 'Cover Story',
    secondary_feature: 'Feature',
    platform_feature: 'Inside Smarter.Poker',
    strategy_ai_coach: 'Coaching Desk',
};

function parseNumberedPoint(text) {
    const m = /^(\d+)[.)]\s*([^:]{4,90}):\s*([\s\S]+)$/.exec(cleanText(text));
    return m ? { n: m[1], title: m[2], body: m[3] } : null;
}

/** Cover story, secondary feature, platform feature and AI coach pages. */
function FeatureArticleLayout({ page, issueMeta, mode }) {
    const kind = page?.kind;
    const runIndex = Number(page?.runIndex || 0);
    const runLength = Number(page?.runLength || 1);
    const isOpener = runIndex === 0;
    const isLast = runIndex === runLength - 1;
    const pic = pagePicture(page, mode);
    const paragraphs = Array.isArray(page?.paragraphs) ? page.paragraphs : [];
    const kicker = FEATURE_KICKERS[kind] || cleanText(page?.department, 'Feature');
    const deck = page?.subheadline && !deckEchoesCopy(page.subheadline, paragraphs) ? page.subheadline : '';
    const numbered = kind === 'strategy_ai_coach' ? paragraphs.map(parseNumberedPoint) : [];
    const allNumbered = numbered.length > 0 && numbered.every(Boolean);
    const cards = kind === 'platform_feature' ? (page?.items || []).filter((it) => it && (it.title || it.headline)) : [];
    // Every tool a platform page lists is the page, not filler (the headline
    // promises them), so its art takes only the room the cards leave.
    const keepCards = cards.length ? Math.max(cards.length, magazinePromisedItemCount(page)) : 0;
    const isStory = kind === 'cover_feature' || kind === 'secondary_feature';
    const headline = stripContinued(page?.headline);
    const statsFill = isStory && !pic && !allNumbered;
    // The Reader Hand Of The Month prints on p. 33 only, and only when an admin
    // picked it with the player's permission (magazineReaderHandForPage).
    const readerHand = magazineReaderHandForPage(page, issueMeta?.readerHand);

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section={kicker}>
            {isOpener ? (
                <SectionHead kicker={kicker} headline={headline} size="opener" deck={deck} byline={page?.byline} />
            ) : (
                <div className="spm-head">
                    {/* A page that carries another story of the month says so (page.kicker, MAG LAW 38). */}
                    <div className="spm-continued">
                        {isStory ? `${kicker} • ${cleanText(page?.kicker) || 'Continued'}` : kicker}
                    </div>
                    <h3 className={`spm-headline${isStory ? ' spm-headline--sm' : ' spm-headline--md'}`}>{headline}</h3>
                    {deck ? <p className="spm-deck">{cleanText(deck)}</p> : null}
                </div>
            )}
            {/* A numbered coaching column keeps every point; its art takes only the room left over. */}
            <Figure
                src={pic}
                mode={mode}
                fill={allNumbered || keepCards > 0}
                side={isLowResolutionPhoto(page)}
                ratio={isOpener ? '3 / 2' : '16 / 9'}
                caption={cleanText(page?.imageCaption)}
                credit={photoCredit(page)}
            />
            {allNumbered ? (
                <div className="spm-stack spm-stack--keep">
                    {numbered.map((pt) => (
                        <div key={pt.n} className="spm-point">
                            <span className="spm-point__num">{pt.n}</span>
                            <div>
                                <div className="spm-point__title">{pt.title}</div>
                                <p className="spm-point__text">
                                    {pt.body}
                                    {isLast && pt === numbered[numbered.length - 1] ? (
                                        <span className="spm-endmark" aria-hidden="true">
                                            {'■'}
                                        </span>
                                    ) : null}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                // Every feature opens on a drop cap and closes on the end mark
                // (rule 12); full-width copy runs in two columns (rule 10).
                <Copy paragraphs={paragraphs} dropcap={isOpener} cols endmark={isLast} />
            )}
            {readerHand ? <ReaderHandBox hand={readerHand} /> : null}
            {readerHand ? null : <PullQuote text={page?.pullQuote} />}
            <Briefs items={cards} mode={mode} keep={keepCards} />
            {Array.isArray(page?.stats) && page.stats.length ? (
                // A story page with no picture gives its numbers the room left over, one
                // figure to a row, instead of leaving the bottom third of the page blank.
                <div className={`spm-box${statsFill ? ' spm-box--fill' : ''}`}>
                    <div className="spm-box__title">By The Numbers</div>
                    <Stats stats={page.stats} cols={statsFill ? 1 : 3} />
                </div>
            ) : null}
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

function StandingsTableLayout({ page, issueMeta, mode }) {
    const isKings = page?.kind === 'kings_club_champions';
    const rows =
        Array.isArray(page?.standings) && page.standings.length
            ? page.standings
            : Array.isArray(page?.items)
              ? page.items
              : [];
    const displayRows = rows.slice(0, 13);
    const hand = page?.spot?.kind === 'hand_of_month' ? page.spot : null;
    // Player stories print only from the manifest's own granted stories.
    const stories = magazinePlayerStoriesForPage(page, issueMeta?.playerStories);
    const championStory = stories.find((st) => st.kind === 'club_champion') || null;
    const handStory = stories.find((st) => st.kind === 'hand_of_month') || null;
    const isOpener = !page?.runIndex;
    const art = pagePicture(page, mode);
    // A page may carry its own kicker and column labels, so a real results
    // board (a money list, a champions board) is never mislabeled as points.
    const kicker = cleanText(page?.kicker) || (isKings ? 'Kings Club 25450' : 'Player Of The Year');
    const labels = page?.standingsLabels && typeof page.standingsLabels === 'object' ? page.standingsLabels : {};
    const rankLabel = cleanText(labels.rank) || 'Rank';
    const playerLabel = cleanText(labels.player) || 'Player';
    const valueLabel = cleanText(labels.value) || 'Points';

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section={kicker}>
            <SectionHead kicker={kicker} headline={page?.headline} size="md" deck={isOpener ? page?.subheadline : ''} />
            {isOpener ? <Figure src={art} mode={mode} ratio={isKings ? '16 / 7' : '16 / 5'} /> : null}
            {displayRows.length ? (
            <table className="spm-table">
                <thead>
                    {isKings ? (
                        <tr>
                            <th>#</th>
                            <th>Event</th>
                            <th className="spm-num">Entries</th>
                            <th className="spm-num">Buy-In</th>
                            <th className="spm-num">Prize Pool</th>
                        </tr>
                    ) : (
                        <tr>
                            <th>{rankLabel}</th>
                            <th>{playerLabel}</th>
                            <th className="spm-num">{valueLabel}</th>
                        </tr>
                    )}
                </thead>
                <tbody>
                    {displayRows.map((r, i) =>
                        isKings ? (
                            <tr key={i}>
                                <td className="spm-rank">{r.rank || i + 1}</td>
                                <td>
                                    <b>{cleanText(r.name || r.eventName || r.headline)}</b>
                                    {r.gameType ? <small>{cleanText(r.gameType)}</small> : null}
                                </td>
                                <td className="spm-num">{Number(r.players) > 0 ? Number(r.players).toLocaleString('en-US') : ''}</td>
                                <td className="spm-num">{Number(r.buyInChips) > 0 ? formatChipsOnly(Number(r.buyInChips)) : cleanText(r.buyInLabel)}</td>
                                <td className="spm-num">{formatSafeChips(r)}</td>
                            </tr>
                        ) : (
                            <tr key={i}>
                                <td className="spm-rank">{r.rank || i + 1}</td>
                                <td>
                                    <b>{cleanText(r.playerName || r.name)}</b>
                                    {r.detail || r.country ? <small>{cleanText(r.detail || r.country)}</small> : null}
                                </td>
                                <td className="spm-num">{Number(r.points) ? Number(r.points).toLocaleString('en-US') : cleanText(r.points)}</td>
                            </tr>
                        )
                    )}
                </tbody>
            </table>
            ) : null}
            {championStory ? <PlayerStoryBox story={championStory} /> : null}
            {isKings && hand ? <HandOfTheMonthBox hand={hand} /> : null}
            {handStory ? <PlayerStoryBox story={handStory} /> : null}
            <Copy paragraphs={page?.paragraphs} cols />
            {/* A results page whose list runs short carries a pull quote from its
                facing page instead of a blank bottom; copyfit drops it first. */}
            <PullQuote text={page?.pullQuote} />
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

/**
 * Hand Of The Month (MAG LAW 37): the biggest pot a Club Arena player shared
 * this month. Everything printed comes from the shared hand itself; the
 * printed replay link replaces a QR code so page 24 keeps the join QR.
 */
function HandOfTheMonthBox({ hand }) {
    return (
        <div className="spm-box spm-hand">
            <div className="spm-box__title">{cleanText(hand.title) || 'The Biggest Pot Shared This Month'}</div>
            <div className="spm-hand__headline">{cleanText(hand.headline)}</div>
            <div className="spm-hand__board">
                <span className="spm-hand__label">Board</span>
                <PlayingCards cards={hand.board} />
            </div>
            {hand.factsLine ? <p className="spm-hand__facts">{cleanText(hand.factsLine)}</p> : null}
            {hand.summary ? <p className="spm-hand__summary">{cleanText(hand.summary)}</p> : null}
            {hand.replayLabel ? (
                <p className="spm-hand__replay">
                    Watch The Replay: <b>{cleanText(hand.replayLabel)}</b>
                </p>
            ) : null}
        </div>
    );
}

/**
 * A player story (Club Champion, the player behind the Hand Of The Month): the
 * exact words the player saw and agreed to, under their screen name, and
 * nothing else. Only stories from a granted permission reach this box.
 */
function PlayerStoryBox({ story }) {
    const body = (Array.isArray(story?.body) ? story.body : []).map((p) => cleanText(p)).filter(Boolean);
    if (!body.length) return null;
    return (
        <aside className="spm-box spm-player-story" data-magazine-player-story={story.kind}>
            <div className="spm-box__title">{cleanText(story.label)}</div>
            <div className="spm-player-story__headline">{cleanText(story.headline)}</div>
            {body.map((p, i) => (
                <p key={i} className="spm-player-story__text">
                    {p}
                </p>
            ))}
        </aside>
    );
}

/**
 * The Reader Hand Of The Month: the player's own words under their screen
 * name, exactly as an admin approved and picked them. Never dropped by
 * copyfit (it carries no data-spm-optional).
 */
function ReaderHandBox({ hand }) {
    const body = (Array.isArray(hand?.body) ? hand.body : []).map((p) => cleanText(p)).filter(Boolean);
    if (!body.length) return null;
    return (
        <aside className="spm-box spm-player-story spm-reader-hand" data-magazine-reader-hand="1">
            <div className="spm-box__title">{cleanText(hand.label)}</div>
            <div className="spm-player-story__headline">{cleanText(hand.headline)}</div>
            {body.map((p, i) => (
                <p key={i} className="spm-player-story__text">
                    {p}
                </p>
            ))}
        </aside>
    );
}

function PlayingCards({ cards }) {
    const list = (Array.isArray(cards) ? cards : []).map((c) => String(c || '').trim()).filter(Boolean);
    if (!list.length) return null;
    return (
        <span className="spm-cards">
            {list.map((c, i) => (
                <span key={i} className={`spm-card${isRedCard(c) ? ' spm-card--red' : ''}`}>
                    {c}
                </span>
            ))}
        </span>
    );
}

function OptionRow({ option, className, interactive, onPick, children }) {
    const key = String(option?.key || '');
    const body = (
        <>
            <span className="spm-option__key">{key}</span>
            <span>
                {cleanText(option?.label)}
                {children}
            </span>
        </>
    );
    return interactive ? (
        <button type="button" className={`${className} spm-option--button`} onClick={() => onPick(key)}>
            {body}
        </button>
    ) : (
        <div className={className}>{body}</div>
    );
}

const SPOT_VOTE_BUS_EVENT = 'sp_magazine_spot_vote_updated';
const spotVoteSessionCache = new Map();

/**
 * Live reader tallies for a Strategy Lab spot. Reads the current count from
 * /api/news/spot-vote, records the reader's pick, and shares fresh tallies
 * between the setup and verdict pages of the same spot. Print proofs never
 * fetch: they keep the tallies frozen in the manifest.
 */
function useLiveSpotVotes(spotSlug, fallbackVotes, live) {
    const [votes, setVotes] = useState(() =>
        spotSlug && spotVoteSessionCache.has(spotSlug)
            ? spotVoteSessionCache.get(spotSlug)
            : parseLiveSpotVotePayload(null, fallbackVotes)
    );
    const reqSeqRef = useRef(0);
    const postAbortRef = useRef(null);

    useEffect(() => {
        setVotes(
            spotSlug && spotVoteSessionCache.has(spotSlug)
                ? spotVoteSessionCache.get(spotSlug)
                : parseLiveSpotVotePayload(null, fallbackVotes)
        );
        if (!live || !spotSlug || typeof window === 'undefined' || typeof fetch !== 'function') return undefined;

        const reqId = reqSeqRef.current + 1;
        reqSeqRef.current = reqId;
        const controller = new AbortController();
        fetch(`/api/news/spot-vote?spot=${encodeURIComponent(spotSlug)}`, { method: 'GET', signal: controller.signal })
            .then((res) => (res.ok ? res.json().catch(() => null) : null))
            .then((data) => {
                if (controller.signal.aborted || reqSeqRef.current !== reqId) return;
                const parsed = parseLiveSpotVotePayload(data);
                if (parsed) {
                    spotVoteSessionCache.set(spotSlug, parsed);
                    setVotes(parsed);
                }
            })
            .catch(() => {});

        const onExternalVote = (evt) => {
            const detail = evt?.detail;
            if (detail && detail.slug === spotSlug && detail.votes) setVotes(detail.votes);
        };
        window.addEventListener(SPOT_VOTE_BUS_EVENT, onExternalVote);
        return () => {
            controller.abort();
            if (postAbortRef.current) {
                postAbortRef.current.abort();
                postAbortRef.current = null;
            }
            window.removeEventListener(SPOT_VOTE_BUS_EVENT, onExternalVote);
        };
    }, [spotSlug, live, fallbackVotes]);

    const castVote = useCallback(
        (rawKey) => {
            const key = String(rawKey || '').trim().toUpperCase();
            if (!live || !spotSlug || !['A', 'B', 'C'].includes(key) || typeof fetch !== 'function') return;
            if (postAbortRef.current) postAbortRef.current.abort();
            const controller = new AbortController();
            postAbortRef.current = controller;
            const reqId = reqSeqRef.current + 1;
            reqSeqRef.current = reqId;
            fetch('/api/news/spot-vote', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ spot: spotSlug, pick: key }),
                signal: controller.signal,
            })
                .then((res) => (res.ok ? res.json().catch(() => null) : null))
                .then((data) => {
                    if (controller.signal.aborted || reqSeqRef.current !== reqId) return;
                    const parsed = parseLiveSpotVotePayload(data);
                    if (!parsed) return;
                    spotVoteSessionCache.set(spotSlug, parsed);
                    setVotes(parsed);
                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent(SPOT_VOTE_BUS_EVENT, { detail: { slug: spotSlug, votes: parsed } }));
                    }
                })
                .catch(() => {});
        },
        [live, spotSlug]
    );

    return [votes, castVote];
}

export function parseLiveSpotVotePayload(data, fallbackVotes = null) {
    const src = data?.votes || data?.counts || fallbackVotes;
    if (!src || typeof src !== 'object') return null;
    const a = Math.max(0, Math.floor(Number(src.A || 0)));
    const b = Math.max(0, Math.floor(Number(src.B || 0)));
    const c = Math.max(0, Math.floor(Number(src.C || 0)));
    const computedTotal = a + b + c;
    const rawTotal = Number(data?.total ?? src.total ?? computedTotal);
    const total = Number.isFinite(rawTotal) && rawTotal >= computedTotal ? Math.floor(rawTotal) : computedTotal;
    return { A: a, B: b, C: c, total };
}

function StrategyColumnLayout({ page, issueMeta, mode }) {
    const [picked, setPicked] = useState('');
    const spot = page?.spot || {};
    const options = Array.isArray(page?.items) && page.items.length ? page.items : Array.isArray(spot.options) ? spot.options : [];
    const correctKey = String(spot.correctKey || '');
    const freqMatch = typeof spot.solverFrequency === 'string' ? /^(\d+(?:\.\d+)?)%/.exec(spot.solverFrequency.trim()) : null;
    const rawSolverPct = spot.solverPct ?? (freqMatch ? Number(freqMatch[1]) : null);
    const solverPct =
        rawSolverPct != null && Number.isFinite(Number(rawSolverPct)) ? Math.min(100, Math.max(0, Number(rawSolverPct))) : null;
    const interactive = !isPrint(mode);
    const spotSlug = String(spot.slug || '').trim();
    const [liveVotes, castVote] = useLiveSpotVotes(spotSlug, spot.communityVotes, interactive);
    const votes = (interactive && liveVotes) || spot.communityVotes || {};
    const totalVotes = Number(votes.total) || 0;
    const pickOption = (key) => {
        setPicked(key);
        castVote(key);
    };
    const isSetup =
        page?.meta?.spreadHalf === 'setup' ||
        (page?.meta?.spreadHalf !== 'verdict' && Array.isArray(page?.items) && page.items.length > 0);
    const spotCard = pagePicture(page, mode);
    const paragraphs = Array.isArray(page?.paragraphs) ? page.paragraphs : [];
    const labLabel = page?.kind === 'strategy_icm' ? 'ICM Lab' : page?.kind === 'strategy_plo' ? 'PLO Lab' : 'NLH Lab';

    if (isSetup) {
        const [situation, ...rest] = paragraphs;
        return (
            <Frame page={page} issueMeta={issueMeta} mode={mode} section="The Strategy Lab">
                <SectionHead kicker={`The Strategy Lab • ${labLabel}`} headline={page?.headline} size="md" deck={page?.subheadline} byline={page?.byline} />
                <Figure src={spotCard} mode={mode} fill contain alt={cleanText(spot.title)} />
                <div className="spm-box">
                    <div className="spm-box__title">The Situation</div>
                    <div className="spm-hand">
                        {Array.isArray(spot.heroCards) && spot.heroCards.some(Boolean) ? (
                            <div>
                                <div className="spm-stat__label">Hero</div>
                                <PlayingCards cards={spot.heroCards} />
                            </div>
                        ) : null}
                        {Array.isArray(spot.boardCards) && spot.boardCards.some(Boolean) ? (
                            <div>
                                <div className="spm-stat__label">Board</div>
                                <PlayingCards cards={spot.boardCards} />
                            </div>
                        ) : null}
                    </div>
                    <Copy paragraphs={[situation || spot.situation]} style={{ textAlign: 'left' }} />
                </div>
                <div>
                    <div className="spm-box__title">Your Move</div>
                    {options.map((o) => (
                        <OptionRow
                            key={o?.key}
                            option={o}
                            className={`spm-option${picked && picked === String(o?.key) ? ' spm-option--picked' : ''}`}
                            interactive={interactive}
                            onPick={pickOption}
                        >
                            {picked && totalVotes > 0 ? (
                                <span className="spm-bar">
                                    <i style={{ width: `${Math.round(((Number(votes[String(o?.key)]) || 0) * 100) / totalVotes)}%` }} />
                                </span>
                            ) : null}
                        </OptionRow>
                    ))}
                </div>
                <p className="spm-caption spm-caption--note">
                    {picked
                        ? `You picked ${picked}. Turn the page for the verdict.`
                        : cleanText(rest.join(' '), 'Lock in your answer, then turn the page for the verdict.')}
                </p>
                <div className="spm-push" data-spm-optional="3">
                    <QrBlock page={page} mode={mode} />
                </div>
            </Frame>
        );
    }

    const takeaway = paragraphs.find((p) => /^key takeaway/i.test(String(p)));
    const analysis = paragraphs.filter((p) => p !== takeaway);
    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="The Strategy Lab">
            <SectionHead kicker={`${cleanText(spot.verdictLabel, 'Solver Verdict')} • ${labLabel}`} headline={page?.headline} size="md" deck={page?.subheadline} />
            <div className="spm-verdict spm-verdict-fill">
                <div>
                    {solverPct != null ? <div className="spm-bignum">{`${solverPct}%`}</div> : null}
                    <div className="spm-stat__label">{magazineVerdictLabel(cleanText(spot.solverFrequency), solverPct)}</div>
                </div>
                <div>
                    {options.map((o) => {
                        const key = String(o?.key || '');
                        const share = totalVotes > 0 ? Math.round(((Number(votes[key]) || 0) * 100) / totalVotes) : null;
                        return (
                            <OptionRow key={key} option={o} className={`spm-option${key === correctKey ? ' spm-option--correct' : ''}`} interactive={false}>
                                {share != null ? (
                                    <span className="spm-bar">
                                        <i style={{ width: `${share}%` }} />
                                    </span>
                                ) : null}
                            </OptionRow>
                        );
                    })}
                    <div className="spm-caption">
                        {totalVotes > 0 ? magazineReaderVotesLabel(totalVotes) : 'Reader Voting Is Open On Smarter.Poker'}
                    </div>
                </div>
            </div>
            <div className="spm-box">
                <div className="spm-box__title">Why It Works</div>
                <Copy paragraphs={analysis.length ? analysis : [spot.evSummary]} style={{ textAlign: 'left' }} />
            </div>
            {takeaway ? <PullQuote text={String(takeaway).replace(/^key takeaway:\s*/i, '')} /> : null}
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

/**
 * The reader's score under the last quiz page. A signed-in player's score is
 * the server's (first attempt); a guest's is shown but not saved.
 */
function QuizScoreLine({ quiz, correct, total, slug }) {
    const you = quiz?.board?.you || null;
    const shownCorrect = you ? you.correct : correct;
    const shownTotal = you ? you.total : total;
    const month = quiz?.board?.monthLabel || '';
    let note = null;
    if (quiz.saving) note = 'Saving Your Score.';
    else if (you) note = `Saved. You Rank #${you.rank} On The ${month ? `${month} ` : ''}Board. Your First Attempt Is The One That Counts.`;
    else if (quiz.error) note = quiz.error;
    else if (!quiz.signedIn && quiz.status !== 'unavailable') note = 'GUEST';
    return (
        <p className="spm-caption spm-quiz-score" role="status" data-magazine-quiz-score="1">
            <b>{`Your Score: ${shownCorrect} Of ${shownTotal}.`}</b>{' '}
            {note === 'GUEST' ? (
                <>
                    {'Guest Scores Are Not Saved. '}
                    <Link href={`/auth/login?redirect=${encodeURIComponent(`/hub/magazine/${slug || 'latest'}?page=35`)}`} className="spm-quiz-score__link">
                        Sign In To Save Your Score
                    </Link>
                </>
            ) : (
                note
            )}
        </p>
    );
}

function TheTestQuizLayout({ page, issueMeta, mode }) {
    const interactive = !isPrint(mode);
    // One shared state per issue for both quiz pages: a signed-in player's
    // saved picks come back, and the first attempt is kept (useMagazineQuiz).
    const [quiz, pickAnswer] = useMagazineQuiz(interactive ? issueMeta?.slug : '');
    const answers = quiz.answers;
    const allKeys = quizKeysFromPage(page);
    const questions = (Array.isArray(page?.items) ? page.items : []).slice(0, 4);
    const isOpener = !page?.runIndex;
    const isLast = Number(page?.runIndex || 0) === Number(page?.runLength || 1) - 1;
    const answerKey = Array.isArray(page?.meta?.answerKey) ? page.meta.answerKey : [];
    const art = pagePicture(page, mode);
    const allAnswered = allKeys.length > 0 && allKeys.every((q) => answers[q.key]);
    const myCorrect = allKeys.filter((q) => answers[q.key] && answers[q.key] === q.answer).length;

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="The Smarter.Poker Test">
            {isOpener ? <Figure src={art} mode={mode} ratio="16 / 5" /> : null}
            <SectionHead
                kicker={isOpener ? 'The Smarter.Poker Test' : 'The Test • Continued'}
                headline={isOpener ? page?.headline : ''}
                size="md"
                deck={isOpener ? page?.subheadline : ''}
            />
            {/* The questions never shrink under the answer key; a crowded page drops the QR first. */}
            <div className="spm-stack spm-stack--keep">
                {questions.map((q, qIdx) => {
                    const qNum = Number(q?.number || qIdx + 1);
                    const qKey = String(q?.slug || qNum);
                    const correct = String(q?.answerKey || q?.correctKey || '');
                    const picked = answers[qKey] || '';
                    return (
                        <div key={qKey}>
                            <div className="spm-question">
                                <span className="spm-toc-entry__num">{qNum}</span>
                                <div>
                                    {q?.badge || q?.categoryLabel ? (
                                        <div className="spm-kicker spm-kicker--sm">{cleanText(q.badge || q.categoryLabel)}</div>
                                    ) : null}
                                    <div className="spm-brief__title">{cleanText(q?.question)}</div>
                                </div>
                            </div>
                            <div className="spm-quiz-options">
                                {(Array.isArray(q?.options) ? q.options.slice(0, 4) : []).map((o) => {
                                    const key = String(o?.key || '');
                                    const cls = `spm-option${picked && key === correct ? ' spm-option--correct' : ''}${picked && key === picked && key !== correct ? ' spm-option--wrong' : ''}`;
                                    return (
                                        <OptionRow
                                            key={key}
                                            option={o}
                                            className={cls}
                                            interactive={interactive && !picked && !quiz.locked}
                                            onPick={(k) => pickAnswer(qKey, k, allKeys.map((q) => q.key))}
                                        />
                                    );
                                })}
                            </div>
                            {picked && q?.explanation ? (
                                <p className="spm-caption spm-caption--note">
                                    <b>{picked === correct ? 'Correct.' : `Answer: ${correct}.`}</b>
                                    {cleanText(q.explanation)}
                                </p>
                            ) : null}
                        </div>
                    );
                })}
            </div>
            {interactive && isLast && allAnswered ? (
                <QuizScoreLine quiz={quiz} correct={myCorrect} total={allKeys.length} slug={issueMeta?.slug} />
            ) : null}
            {isLast && answerKey.length ? (
                <div className="spm-box spm-answer-key">
                    <div className="spm-box__title">Answer Key • Printed Upside Down, No Peeking</div>
                    {/* As in print magazines, the key sits upside down beside the questions. */}
                    <div className="spm-answer-key__body">
                        {answerKey.map((a, i) => (
                            <p key={i} className="spm-caption spm-answer">
                                <b>{`${a.number || i + 1}. ${cleanText(a.answerKey)}`}</b>
                                {cleanText(a.explanation)}
                            </p>
                        ))}
                    </div>
                </div>
            ) : null}
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

/* ------------------------------------------------------------------ */
/* House sections (pass 6): Feature Spotlight, Hand Of The Month and   */
/* New On Smarter.Poker.                                               */
/* ------------------------------------------------------------------ */

const SUIT_SYMBOLS = { s: '♠', h: '♥', d: '♦', c: '♣' };

/** "Kd" -> "K♦" and "Td" -> "10♦"; anything else is printed as given. */
export function magazineCardLabel(code) {
    const m = /^([2-9TJQKA]|10)([shdc])$/i.exec(String(code || '').trim());
    if (!m) return String(code || '').trim();
    const rank = m[1].toUpperCase() === 'T' ? '10' : m[1].toUpperCase();
    // U+FE0E keeps the suit a text glyph, never a color emoji.
    return `${rank}${SUIT_SYMBOLS[m[2].toLowerCase()]}︎`;
}

function HandCards({ cards }) {
    const list = (Array.isArray(cards) ? cards : []).map((c) => String(c || '').trim()).filter(Boolean);
    if (!list.length) return null;
    return <PlayingCards cards={list.map(magazineCardLabel)} />;
}

/** Feature Spotlight (pp. 18-19): a screenshot and what the feature does, then four steps. */
function FeatureSpotlightLayout({ page, issueMeta, mode }) {
    const meta = page?.meta || {};
    const name = cleanText(meta.featureName, 'Smarter.Poker');
    const isIntro = meta.spreadHalf !== 'howto';
    const shot = pagePicture(page, mode);
    const steps = (Array.isArray(page?.items) ? page.items : []).filter((s) => s && (s.headline || s.title));
    const w = Number(meta.screenshotWidth) || 500;
    const h = Number(meta.screenshotHeight) || 785;
    const cta = cleanText(page?.ctaLabel, `Open ${name}`);

    if (isIntro) {
        return (
            <Frame page={page} issueMeta={issueMeta} mode={mode} section="Feature Spotlight">
                <SectionHead kicker={`Feature Spotlight • ${name}`} headline={page?.headline} size="opener" deck={page?.subheadline} byline={page?.byline} />
                <div className="spm-spotlight">
                    {shot ? (
                        <figure className="spm-spotlight__phone" data-spm-figure="1">
                            <div className="spm-spotlight__screen">
                                <MagImg src={shot} alt={cleanText(page?.imageCaption, `${name} on a phone`)} mode={mode} width={w} height={h} />
                            </div>
                            {page?.imageCaption ? <figcaption className="spm-caption">{cleanText(page.imageCaption)}</figcaption> : null}
                        </figure>
                    ) : null}
                    <div className="spm-spotlight__copy">
                        <div className="spm-box__title">What It Does</div>
                        <Copy paragraphs={page?.paragraphs} dropcap />
                        {Array.isArray(page?.stats) && page.stats.length ? (
                            <div className="spm-box">
                                <div className="spm-box__title">At A Glance</div>
                                <Stats stats={page.stats} cols={1} />
                            </div>
                        ) : null}
                    </div>
                </div>
                <div className="spm-push" data-spm-optional="3">
                    <QrBlock page={page} mode={mode} />
                </div>
            </Frame>
        );
    }

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="Feature Spotlight">
            <SectionHead kicker={`Feature Spotlight • How To Use ${name}`} headline={page?.headline} size="md" deck={page?.subheadline} />
            <ol className="spm-steps spm-stack--keep">
                {steps.map((st, i) => (
                    <li key={i} className="spm-point">
                        <span className="spm-point__num">{Number(st.stepNumber) || i + 1}</span>
                        <div>
                            <div className="spm-point__title">{cleanText(st.headline || st.title)}</div>
                            {st.summary ? <p className="spm-point__text">{cleanText(st.summary)}</p> : null}
                        </div>
                    </li>
                ))}
            </ol>
            <div className="spm-box spm-spotlight__cta">
                <div className="spm-box__title">Try It Now</div>
                <p className="spm-spotlight__cta-text">
                    <MagLink href={page?.ctaUrl} mode={mode} className="spm-spotlight__cta-link">
                        {isPrint(mode) ? `${cta}: ${formatReadableShortPath(page?.qrUrl || page?.ctaUrl)}` : cta}
                    </MagLink>
                </p>
            </div>
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

const HAND_PICK_EVENT = 'sp_magazine_hand_pick';
const handPickCache = new Map();

/** The reader's pick on the Hand Of The Month, shared by its spot and answer pages. */
function useHandPick(slug) {
    const [pick, setPick] = useState(() => (slug ? handPickCache.get(slug) || '' : ''));
    useEffect(() => {
        if (!slug || typeof window === 'undefined') return undefined;
        const onPick = (e) => {
            if (e?.detail?.slug === slug) setPick(String(e.detail.key || ''));
        };
        window.addEventListener(HAND_PICK_EVENT, onPick);
        return () => window.removeEventListener(HAND_PICK_EVENT, onPick);
    }, [slug]);
    const choose = useCallback(
        (key) => {
            if (!slug) return;
            const first = !handPickCache.has(slug);
            handPickCache.set(slug, key);
            setPick(key);
            if (first) sendMagazineEvent(MAGAZINE_HAND_PICK_EVENT, { hand: String(slug).slice(0, 80), pick: String(key).slice(0, 2) });
            if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HAND_PICK_EVENT, { detail: { slug, key } }));
        },
        [slug]
    );
    return [pick, choose];
}

/** Hand Of The Month (pp. 38-39): a hypothetical spot, then the answer on the next page. */
function HandOfTheMonthLayout({ page, issueMeta, mode }) {
    const meta = page?.meta || {};
    const hand = meta.hand && typeof meta.hand === 'object' ? meta.hand : null;
    const slug = String(meta.handSlug || hand?.slug || '');
    const [pick, choose] = useHandPick(slug);
    const [revealed, setRevealed] = useState(false);
    const interactive = !isPrint(mode);
    const label = cleanText(meta.label, 'Hypothetical Hand');
    if (!hand) return <FeatureArticleLayout page={page} issueMeta={issueMeta} mode={mode} />;
    const options = Array.isArray(hand.options) ? hand.options : [];
    const correct = String(hand.answer || '');
    const answerPage = Number(page?.pageNumber || 0) + 1;

    if (meta.spreadHalf !== 'answer') {
        return (
            <Frame page={page} issueMeta={issueMeta} mode={mode} section="Hand Of The Month">
                <div className="spm-hypo" role="note">
                    <b>{label}</b> A Spot We Built For Study. It Is Not A Real Hand And Names No Real Player.
                </div>
                <SectionHead kicker={`Hand Of The Month • ${label}`} headline={page?.headline} size="md" deck={page?.subheadline} />
                <div className="spm-hand-hero">
                    <div>
                        <div className="spm-hand__label">Your Hand</div>
                        <HandCards cards={hand.heroCards} />
                    </div>
                    <div className="spm-hand-hero__facts">
                        <span>{`Hero: ${cleanText(hand.heroSeat)}`}</span>
                        {hand.villainSeat ? <span>{`Opponent: ${cleanText(hand.villainSeat)}`}</span> : null}
                        {hand.effectiveStackBb ? <span>{`Effective Stack: ${cleanText(String(hand.effectiveStackBb))}bb`}</span> : null}
                    </div>
                </div>
                <Copy paragraphs={[hand.setup]} />
                <div className="spm-streets spm-stack--keep">
                    {(Array.isArray(hand.streets) ? hand.streets : []).map((st, i) => (
                        <div key={i} className="spm-street">
                            <div className="spm-street__head">
                                <span className="spm-street__name">{cleanText(st.street)}</span>
                                <HandCards cards={st.board} />
                            </div>
                            <p className="spm-street__action">{cleanText(st.action)}</p>
                        </div>
                    ))}
                </div>
                <div className="spm-box spm-hand-question">
                    <div className="spm-box__title">Your Decision</div>
                    <div className="spm-brief__title">{cleanText(hand.question)}</div>
                    <div className="spm-quiz-options">
                        {options.map((o) => {
                            const key = String(o?.key || '');
                            return (
                                <OptionRow
                                    key={key}
                                    option={o}
                                    className={`spm-option${pick && key === pick ? ' spm-option--picked' : ''}`}
                                    interactive={interactive && !pick}
                                    onPick={choose}
                                />
                            );
                        })}
                    </div>
                    <p className="spm-caption spm-caption--note">
                        {pick
                            ? `You picked ${pick}. Turn to page ${answerPage} for the answer.`
                            : interactive
                              ? `Make your pick, then turn to page ${answerPage} for the answer.`
                              : `Make your pick, then check the answer on page ${answerPage}.`}
                    </p>
                </div>
            </Frame>
        );
    }

    const answerOption = options.find((o) => String(o?.key) === correct) || null;
    const showAnswer = !interactive || revealed || Boolean(pick);
    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="Hand Of The Month">
            <SectionHead kicker={`Hand Of The Month • ${label} • The Answer`} headline={showAnswer ? page?.headline : 'The Answer'} size="md" deck={showAnswer ? page?.subheadline : ''} />
            <div className="spm-reveal">
                <div className="spm-reveal__body" aria-hidden={showAnswer ? undefined : 'true'} inert={showAnswer ? undefined : ''}>
                    <div className="spm-box spm-hand-verdict">
                        <div className="spm-box__title">{answerOption ? `Best Play: ${correct}, ${cleanText(answerOption.label)}` : 'Best Play'}</div>
                        {pick ? (
                            <p className="spm-caption spm-caption--note">
                                <b>{pick === correct ? 'You got it.' : `You picked ${pick}.`}</b>
                            </p>
                        ) : null}
                        <p className="spm-hand-verdict__text">{cleanText(hand.verdict)}</p>
                    </div>
                    <Copy paragraphs={page?.paragraphs} cols endmark />
                    {Array.isArray(page?.stats) && page.stats.length ? (
                        <div className="spm-box">
                            <div className="spm-box__title">The Key Numbers</div>
                            <Stats stats={page.stats} cols={3} />
                        </div>
                    ) : null}
                </div>
                {showAnswer ? null : (
                    <button type="button" className="spm-reveal__cover" onClick={() => setRevealed(true)}>
                        <span className="spm-reveal__title">Reveal The Answer</span>
                        <span className="spm-reveal__note">{`Make your pick on page ${Number(page?.pageNumber || 1) - 1} first, or tap to see the answer now.`}</span>
                    </button>
                )}
            </div>
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

/** New On Smarter.Poker (pp. 40-41): what shipped this month, each with its place in the app. */
function NewOnSmarterPokerLayout({ page, issueMeta, mode }) {
    const period = issueMeta?.issuePeriod || '';
    const rows = (Array.isArray(page?.items) ? page.items : [])
        .filter((it) => it && (it.headline || it.title))
        .map((it) => {
            const href = magazineFeatureItemWebHref(it, { period });
            const qrUrl = magazineFeatureItemQrUrl(it);
            return {
                ...it,
                // The headline links to the same tagged page as the button.
                url: href || it.url,
                featureLink:
                    href || qrUrl
                        ? {
                              href,
                              qrUrl,
                              label: magazineFeatureItemCtaLabel(it),
                              period,
                              featureId: it.releaseId || '',
                              area: it.category || '',
                          }
                        : null,
            };
        })
        .map((it) => ({
            ...it,
            badge: [cleanText(it.category), it.dates ? `Shipped ${cleanText(it.dates)}` : ''].filter(Boolean).join(' • '),
            category: '',
            sourceName: '',
            byline: '',
            imageUrl: '',
            masterImageUrl: '',
        }));
    const isOpener = !page?.runIndex;
    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section="New On Smarter.Poker">
            <SectionHead
                kicker={isOpener ? 'New On Smarter.Poker' : 'New On Smarter.Poker • Continued'}
                headline={page?.headline}
                size={isOpener ? 'opener' : 'md'}
                deck={page?.subheadline}
                byline={isOpener ? page?.byline : ''}
            />
            <Briefs items={rows} mode={mode} keep={rows.length} />
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

function DirectoryGridLayout({ page, issueMeta, mode }) {
    const kind = page?.kind;
    const items = (Array.isArray(page?.items) ? page.items : []).filter((it) => it && (it.headline || it.title));
    const art = pagePicture(page, mode);
    const isVideo = kind === 'video_tool_spotlight' && items.some((it) => it.videoId);
    const isTools = kind === 'video_tool_spotlight' && !isVideo;
    const isRadar = kind === 'live_series_radar';
    const isOpener = !page?.runIndex;
    const section = isVideo ? 'Video Spotlight' : isTools ? 'Pro Tools' : isRadar ? 'Live Series Radar' : 'Poker Rooms';
    const leadIdx = Number.isInteger(page?.leadItemIndex) && page.leadItemIndex >= 0 ? page.leadItemIndex : -1;
    const lead = isVideo && leadIdx >= 0 && art ? items[leadIdx] : null;
    const others = items.filter((it) => it !== lead);
    // "Three Quick Lessons" prints three: the promised items never drop, so the
    // lead picture and the type give the room instead.
    const promised = magazinePromisedItemCount(page);
    const keepOthers = promised ? Math.max(0, promised - (lead ? 1 : 0)) : 0;

    return (
        <Frame page={page} issueMeta={issueMeta} mode={mode} section={section}>
            <SectionHead kicker={section} headline={page?.headline} size="md" deck={page?.subheadline} />
            {lead ? (
                <article className="spm-stack spm-stack--tight">
                    <Figure
                        src={art}
                        mode={mode}
                        ratio="16 / 9"
                        play
                        href={lead.url}
                        credit={cleanText(lead.sourceName)}
                        caption={lead.duration ? `Runtime ${cleanText(lead.duration)}` : ''}
                    />
                    <h3 className="spm-headline spm-headline--md">
                        <MagLink href={lead.url} mode={mode}>
                            {cleanText(lead.headline)}
                        </MagLink>
                    </h3>
                    <Copy paragraphs={[lead.summary]} cols />
                </article>
            ) : (
                <Figure src={art} mode={mode} ratio={isOpener ? '16 / 6' : '16 / 5'} caption={page?.imageCaption} credit={photoCredit(page)} />
            )}
            {isRadar ? (
                <table className="spm-table">
                    <thead>
                        <tr>
                            <th>Dates</th>
                            <th>Series</th>
                            <th>Where</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((it, i) => (
                            <tr key={i}>
                                <td className="spm-nowrap">{cleanText(it.dates)}</td>
                                <td>
                                    <b>
                                        <MagLink href={it.url} mode={mode}>
                                            {cleanText(it.headline)}
                                        </MagLink>
                                    </b>
                                </td>
                                <td>
                                    {cleanText(it.venueName)}
                                    {it.city || it.state ? <small>{[it.city, it.state].filter(Boolean).join(', ')}</small> : null}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <Briefs items={others} mode={mode} grid={kind === 'poker_rooms_directory'} fill keep={keepOthers} />
            )}
            <div className="spm-push" data-spm-optional="3">
                <QrBlock page={page} mode={mode} />
            </div>
        </Frame>
    );
}

function BackCoverLayout({ page, mode }) {
    const art = pagePicture(page, mode);
    const sponsor = pageSponsor(page);
    return (
        <>
            {art ? (
                <div className="spm-bleed" data-spm-figure="1">
                    <MagImg src={art} alt="" mode={mode} />
                </div>
            ) : null}
            <div className="spm-shade-bottom" style={{ height: '80%' }} />
            {sponsor ? <div className="spm-ad__label spm-back__adlabel">{`Advertisement • Sponsored By ${sponsor.name}`}</div> : null}
            <div className="spm-overlay-story spm-overlay-story--back">
                {sponsor ? (
                    <div className="spm-back__sponsor">{sponsor.name}</div>
                ) : (
                    <MagImg src={WORDMARK} alt={MAGAZINE_MASTHEAD} className="spm-back__wordmark" mode={mode} />
                )}
                <h2 className="spm-headline spm-headline--xl">{cleanText(page?.headline)}</h2>
                {page?.subheadline ? <p className="spm-deck">{cleanText(page.subheadline)}</p> : null}
                <Copy paragraphs={page?.paragraphs} />
                <Stats stats={page?.stats} cols={3} />
                <QrBlock page={page} mode={mode} />
            </div>
            <div className="spm-cover-foot">
                <span>Smarter.Poker</span>
                <span className="spm-cover-foot__address">{MAGAZINE_POSTAL_ADDRESS}</span>
            </div>
        </>
    );
}

const DARK_KINDS = new Set([
    'front_cover',
    'house_promo_spread',
    'capture_the_moment_left',
    'capture_the_moment_right',
    'cardroom_bundle_cta',
    'back_cover',
]);

/* ------------------------------------------------------------------ */
/* Copyfit                                                             */
/* ------------------------------------------------------------------ */

// Text scale bounds for one page. Text grows to fill a short page and shrinks
// before anything is dropped from a long one.
// COPYFIT_START (DOM only, no React; the layout law test runs this block against a fake page)
export const MAGAZINE_FIT_MIN = 0.86;
export const MAGAZINE_FIT_MAX = 1.22;
export const MAGAZINE_FIT_FLOOR_LIMIT = 0.7;
const FIT_STEP = 0.02;
// A picture squeezed below this share of the page width reads as a sliver, so
// the page leaves it out instead.
export const MAGAZINE_MIN_FIGURE_SHARE = 0.11;

function bodyOverflows(body) {
    if (body.scrollHeight > body.clientHeight + 1) return true;
    // A text stack that flex shrank below its content spills under the block
    // after it (a picture) without growing the body: that is overflow too. A
    // directory list that fills the page (spm-dir-fill) shrinks the same way and
    // would otherwise run its last entry under the scan box.
    return Array.from(body.children || []).some(
        (el) =>
            (el.classList?.contains('spm-stack') || el.classList?.contains('spm-dir-fill')) &&
            el.style?.display !== 'none' &&
            el.scrollHeight > el.clientHeight + 1
    );
}

/**
 * True when a fixed-shape picture has been squeezed shorter than `keep` of its
 * shape (0.97: its full shape; 0.7: a moderate crop a reader still reads as a
 * photo; 0: any squeeze is acceptable).
 */
function figuresSqueezed(body, keep = 0.97) {
    if (!(keep > 0)) return false;
    return Array.from(body.querySelectorAll('.spm-figure__frame[data-spm-ratio]')).some((frame) => {
        if (frame.closest('[data-spm-fit-hidden="1"]')) return false;
        const ratio = Number(frame.dataset.spmRatio);
        const box = frame.getBoundingClientRect();
        return ratio > 0 && box.width > 0 && box.height < (box.width / ratio) * keep;
    });
}

// Moderate crop and the smallest scale it may pair with, before blocks drop.
export const MAGAZINE_FIGURE_KEEP = 0.7;
const SQUEEZE_SCALE_FLOOR = 0.9;

/**
 * Fit one page body. Order:
 *   1. the largest text scale where the page fits and every fixed-shape
 *      picture keeps its full shape (capped at 1.0 when a flexible picture
 *      would otherwise give its height to oversized text);
 *   2. else a scale down to 0.9 where pictures keep at least 70% of their shape;
 *   3. else drop optional blocks (highest data-spm-optional first) until the
 *      page fits at the smallest scale, put back every dropped block that
 *      still fits (most important first), and search the scale again, so the
 *      page never ends with a blank bottom half;
 *   4. last, a picture squeezed to a sliver leaves the page and the scale is
 *      searched once more for the room it freed.
 * Pure DOM, no React state, so the first paint is already the fitted page.
 */
export function fitMagazineBody(body, sheetWidth) {
    if (!body || !sheetWidth) return { scale: 1, dropped: 0 };
    const setScale = (v) => body.style.setProperty('--spm-fit', v.toFixed(2));
    const hideSlivers = () => {
        let hidden = 0;
        body.querySelectorAll('.spm-figure').forEach((fig) => {
            if (fig.dataset.spmFitHidden === '1') return;
            const frame = fig.querySelector('.spm-figure__frame');
            if (frame && frame.getBoundingClientRect().height < sheetWidth * MAGAZINE_MIN_FIGURE_SHARE) {
                fig.style.display = 'none';
                fig.dataset.spmFitHidden = '1';
                hidden += 1;
            }
        });
        return hidden;
    };
    // A page may set a lower floor (data-spm-fit-min) for short label copy
    // such as the contents list; never below 0.7, never above the default.
    const ownMin = Number(body.dataset?.spmFitMin);
    const floor = ownMin > 0 ? Math.max(MAGAZINE_FIT_FLOOR_LIMIT, Math.min(MAGAZINE_FIT_MIN, ownMin)) : MAGAZINE_FIT_MIN;
    const hasFlexFigure = typeof body.querySelector === 'function' && !!body.querySelector('.spm-figure__frame:not([data-spm-ratio])');
    const cap = hasFlexFigure ? Math.min(1, MAGAZINE_FIT_MAX) : MAGAZINE_FIT_MAX;
    const grid = [];
    for (let v = cap; v >= floor - 1e-9; v -= FIT_STEP) grid.push(Number(v.toFixed(2)));
    const fitsAt = (v, keep) => {
        setScale(v);
        return !bodyOverflows(body) && !figuresSqueezed(body, keep);
    };
    // Before anything drops, text stays at or above the standard minimum; a
    // page's own lower floor is only for what is left after the drops.
    const standard = grid.filter((v) => v >= MAGAZINE_FIT_MIN - 1e-9);
    const search = (scales = grid) => {
        const full = scales.find((v) => fitsAt(v, 0.97));
        if (full !== undefined) return full;
        return scales.filter((v) => v >= SQUEEZE_SCALE_FLOOR).find((v) => fitsAt(v, MAGAZINE_FIGURE_KEEP));
    };
    let scale = search(standard);
    let dropped = [];
    if (scale === undefined) {
        const optional = Array.from(body.querySelectorAll('[data-spm-optional]')).sort(
            (a, b) => Number(b.dataset.spmOptional) - Number(a.dataset.spmOptional)
        );
        const dropUntil = (keep, at) => {
            const out = [];
            for (const el of optional) {
                if (fitsAt(at, keep)) break;
                el.style.display = 'none';
                out.push(el);
            }
            return out;
        };
        // Drop for the copy at the standard minimum with the pictures' shape,
        // then without it; only a page that cannot fit at the standard minimum
        // even with every optional block gone uses its own lower floor.
        const tries = [
            [MAGAZINE_FIGURE_KEEP, MAGAZINE_FIT_MIN],
            [0, MAGAZINE_FIT_MIN],
            [MAGAZINE_FIGURE_KEEP, floor],
            [0, floor],
        ];
        let keep = 0;
        let at = floor;
        for (const [k, t] of tries) {
            dropped.forEach((el) => {
                el.style.display = '';
            });
            dropped = dropUntil(k, t);
            keep = k;
            at = t;
            if (fitsAt(t, k)) break;
        }
        // Restore pass: the most important dropped block first.
        for (const el of dropped.slice().reverse()) {
            el.style.display = '';
            if (!fitsAt(at, keep)) el.style.display = 'none';
        }
        dropped = dropped.filter((el) => el.style.display === 'none');
        scale = search();
        if (scale === undefined) scale = grid.find((v) => fitsAt(v, keep));
        if (scale === undefined) scale = floor;
    }
    setScale(scale);
    if (hideSlivers()) {
        const again = search();
        if (again !== undefined) scale = again;
        setScale(scale);
    }
    return { scale, dropped: dropped.length };
}

// COPYFIT_END

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function useMagazineCopyfit(ref, key) {
    useIsoLayoutEffect(() => {
        const sheet = ref.current;
        if (!sheet || typeof window === 'undefined') return undefined;
        let cancelled = false;
        const run = () => {
            if (cancelled) return;
            const width = sheet.getBoundingClientRect().width;
            sheet.querySelectorAll('.spm-body, .spm-fit').forEach((body) => {
                body.querySelectorAll('[data-spm-fit-hidden="1"]').forEach((el) => {
                    el.style.display = '';
                    delete el.dataset.spmFitHidden;
                });
                body.querySelectorAll('[data-spm-optional]').forEach((el) => {
                    el.style.display = '';
                });
                fitMagazineBody(body, width);
            });
        };
        run();
        // Web fonts change line breaks once they load.
        if (document.fonts?.ready) document.fonts.ready.then(run).catch(() => {});
        // Late images and a resized window change the page too; re-fit once per frame at most.
        let frame = 0;
        let lastWidth = sheet.getBoundingClientRect().width;
        const schedule = () => {
            if (frame) return;
            frame = window.requestAnimationFrame(() => {
                frame = 0;
                run();
            });
        };
        const onLoad = (e) => {
            if (e.target?.tagName === 'IMG') schedule();
        };
        sheet.addEventListener('load', onLoad, true);
        const observer =
            typeof ResizeObserver === 'function'
                ? new ResizeObserver(() => {
                      const w = sheet.getBoundingClientRect().width;
                      if (Math.abs(w - lastWidth) > 2) {
                          lastWidth = w;
                          schedule();
                      }
                  })
                : null;
        observer?.observe(sheet);
        return () => {
            cancelled = true;
            if (frame) window.cancelAnimationFrame(frame);
            sheet.removeEventListener('load', onLoad, true);
            observer?.disconnect();
        };
    }, [key]);
}

export function MagazinePageSheet({ page, issueMeta = {}, mode = 'screen', onSelectPage, style = {} }) {
    const kind = String(page?.kind || 'news_rail');
    const props = { page, issueMeta, mode };
    const sheetRef = useRef(null);
    useMagazineCopyfit(sheetRef, `${page?.pageNumber || 0}:${kind}:${page?.headline || ''}`);

    let inner = null;
    if (kind === 'front_cover') {
        inner = <FrontCoverLayout {...props} onSelectPage={onSelectPage} />;
    } else if (kind === 'house_promo_spread') {
        inner = <AdLayout {...props} />;
    } else if (kind === 'editor_first_hand') {
        inner = <EditorFirstHandLayout {...props} />;
    } else if (kind === 'toc_left' || kind === 'toc_right') {
        inner = <TocSpreadLayout {...props} onSelectPage={onSelectPage} />;
    } else if (kind === 'news_rail' || kind === 'final_table_live') {
        inner = <NewsRailLayout {...props} />;
    } else if (kind === 'capture_the_moment_left' || kind === 'capture_the_moment_right') {
        inner = <CaptureTheMomentLayout {...props} />;
    } else if (
        kind === 'cover_feature' ||
        kind === 'secondary_feature' ||
        kind === 'platform_feature' ||
        kind === 'strategy_ai_coach'
    ) {
        inner = <FeatureArticleLayout {...props} />;
    } else if (kind === 'poy_standings' || kind === 'kings_club_champions') {
        inner = <StandingsTableLayout {...props} />;
    } else if (kind === 'strategy_nlh' || kind === 'strategy_icm' || kind === 'strategy_plo') {
        inner = <StrategyColumnLayout {...props} />;
    } else if (kind === 'the_test_quiz') {
        inner = <TheTestQuizLayout {...props} />;
    } else if (kind === 'feature_spotlight') {
        inner = <FeatureSpotlightLayout {...props} />;
    } else if (kind === 'hand_of_the_month') {
        inner = <HandOfTheMonthLayout {...props} />;
    } else if (kind === 'new_on_smarter_poker') {
        inner = <NewOnSmarterPokerLayout {...props} />;
    } else if (kind === 'video_tool_spotlight' || kind === 'live_series_radar' || kind === 'poker_rooms_directory') {
        inner = <DirectoryGridLayout {...props} />;
    } else if (kind === 'cardroom_bundle_cta') {
        inner = <AdLayout {...props} />;
    } else if (kind === 'back_cover') {
        inner = <BackCoverLayout {...props} />;
    } else {
        inner = <FeatureArticleLayout {...props} />;
    }

    return (
        <div
            ref={sheetRef}
            className={`spm-sheet${DARK_KINDS.has(kind) ? ' spm-sheet--dark' : ''}`}
            data-magazine-page={page?.pageNumber || 1}
            data-magazine-kind={kind}
            data-magazine-mode={isPrint(mode) ? 'print' : 'screen'}
            style={style}
        >
            {inner}
        </div>
    );
}

export default MagazinePageSheet;
