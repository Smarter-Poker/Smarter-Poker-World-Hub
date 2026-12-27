/**
 * The Live Edition's week board (Dan, 2026-12-21: "THE 'NEXT WEEKS / CURRENT
 * WEEKS' NEEDS TO BE UPDATED DAILY WITH THE LATEST POKER NEWS, UPGRADES AND
 * ADD ON'S ANYWHERE ON SMARTER.POKER, NEW FEATURES, WRITE UPS ABOUT FEATURES").
 *
 * Pure: no database, no network. Given the month's vault rows (and next
 * month's, for a week that crosses into it), the release notes and the time,
 * it builds two rolling seven-day boards in Central time:
 *
 *   This Week  the past seven days: poker news, results, new Smarter.Poker
 *              features with their write-ups, and new strategy videos.
 *   Next Week  the next seven days: live series and festivals starting or
 *              running, so a reader can plan a trip.
 *
 * The vault is refreshed every six hours and the release notes twice a day,
 * so the board a reader sees is never more than a few hours behind.
 */
import { formatPeriodLabel, stripMagazineDashes } from './magazineSchema.mjs';
import { mergeReleaseNotes, releaseNotesFromVault } from './featureWire.mjs';
import { RELEASE_NOTES } from './releaseNotesRegistry.mjs';
import { rankFeaturesByReaderInterest, readStoredReaderStats, usableReaderStats } from './readerFavorites.mjs';

export const WEEK_BOARD_TIME_ZONE = 'America/Chicago';
const DAY_MS = 86_400_000;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const NEWS_SECTIONS = new Set(['cover_candidate', 'feature_story', 'news_brief', 'photo_essay']);
const str = (v) => (v == null ? '' : String(v));

/** YYYY-MM-DD of `date` on the Central-time calendar. */
export function centralDay(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: WEEK_BOARD_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const get = (t) => parts.find((p) => p.type === t)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Adds whole days to a YYYY-MM-DD calendar day. */
export function addDays(day, n) {
    const t = Date.parse(`${day}T12:00:00Z`);
    return new Date(t + n * DAY_MS).toISOString().slice(0, 10);
}

export function shortDayLabel(day) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(day));
    return m ? `${MONTHS_SHORT[Number(m[2]) - 1]} ${Number(m[3])}` : '';
}

export function rangeLabel(start, end) {
    return `${shortDayLabel(start)} To ${shortDayLabel(end)}`;
}

function nextPeriod(period) {
    const [y, m] = period.split('-').map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** The two issue periods a week board reads: this month and the next. */
export function weekBoardPeriods(now = new Date()) {
    const today = centralDay(now);
    const current = today.slice(0, 7);
    return [current, nextPeriod(current)];
}

/** The first of next month as a label: "January 1". */
export function nextIssueDateLabel(period) {
    const next = nextPeriod(period);
    return `${MONTHS_LONG[Number(next.slice(5, 7)) - 1]} 1`;
}

function isFallbackImage(url) {
    const u = str(url);
    return !u || /[?&]fallback=1\b/.test(u) || /\/api\/news\/email-image\?fallback/.test(u);
}

/** Clips at the last whole sentence that fits `max` characters. */
export function clipToSentence(text, max = 240) {
    const t = stripMagazineDashes(str(text)).replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (end > max * 0.45) return cut.slice(0, end + 1);
    const space = cut.lastIndexOf(' ');
    return `${cut.slice(0, space > 0 ? space : max).replace(/[,;:]$/, '')}...`;
}

function meta(row) {
    return row?.metadata_json && typeof row.metadata_json === 'object' ? row.metadata_json : {};
}

function dedupeKey(text) {
    return stripMagazineDashes(str(text)).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
}

function itemDay(row) {
    const m = meta(row);
    return centralDay(new Date(Date.parse(m.publishedAt || m.startTime || row?.captured_at || 0) || 0));
}

function safeUrl(url) {
    const u = str(url).trim();
    if (/^https:\/\//i.test(u)) return u;
    if (u.startsWith('/') && !u.startsWith('//')) return u;
    return '';
}

/** A series link; the bare Poker Near Me entry only redirects, so it goes straight to the lobby. */
const PNM_LOBBY = '/hub/poker-near-me/lobby';
function seriesUrl(url) {
    const u = safeUrl(url);
    if (!u || /^(?:https:\/\/smarter\.poker)?\/hub\/poker-near-me\/?$/i.test(u)) return PNM_LOBBY;
    return u;
}

/**
 * Builds the board. `vaultItems` are magazine_vault_items rows for the
 * periods weekBoardPeriods() names; `releaseNotes` are RELEASE_NOTES-shaped
 * entries (registry plus banked notes).
 */
export function buildWeekBoard({ vaultItems = [], releaseNotes = [], now = new Date(), readerStats = null } = {}) {
    const today = centralDay(now);
    const thisStart = addDays(today, -6);
    const nextStart = addDays(today, 1);
    const nextEnd = addDays(today, 7);
    const period = today.slice(0, 7);
    const rows = (Array.isArray(vaultItems) ? vaultItems : []).filter((r) => r && !r.is_excluded && str(r.headline).trim());
    const inThisWeek = (day) => day >= thisStart && day <= today;

    const seen = new Set();
    const firstSeen = (text) => {
        const k = dedupeKey(text);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
    };
    const byScoreThenNewest = (a, b) =>
        (Number(b.editorial_score) || 0) - (Number(a.editorial_score) || 0) ||
        str(b.captured_at).localeCompare(str(a.captured_at));

    const news = rows
        .filter((r) => NEWS_SECTIONS.has(r.section) && inThisWeek(itemDay(r)) && !/\bsponsored\b/i.test(str(r.headline)))
        .sort(byScoreThenNewest)
        .filter((r) => firstSeen(r.headline))
        .slice(0, 9)
        .map((r) => ({
            id: str(r.id || r.source_id),
            headline: stripMagazineDashes(r.headline),
            deck: clipToSentence(r.deck || r.body_text || '', 240),
            imageUrl: isFallbackImage(r.vaulted_image_url) ? '' : safeUrl(r.vaulted_image_url),
            source: stripMagazineDashes(meta(r).byline || r.author_byline || ''),
            url: safeUrl(r.canonical_url),
            day: itemDay(r),
            dayLabel: shortDayLabel(itemDay(r)),
        }));

    const results = rows
        .filter((r) => r.section === 'tournament_result' && inThisWeek(itemDay(r)))
        .sort(byScoreThenNewest)
        .filter((r) => firstSeen(r.headline))
        .slice(0, 6)
        .map((r) => ({
            id: str(r.id || r.source_id),
            headline: stripMagazineDashes(r.headline),
            deck: clipToSentence(r.deck || '', 180),
            url: safeUrl(r.canonical_url),
            dayLabel: shortDayLabel(itemDay(r)),
        }));

    const notes = (Array.isArray(releaseNotes) ? releaseNotes : [])
        .filter((n) => n && n.title && /^\d{4}-\d{2}-\d{2}$/.test(str(n.shippedOn)))
        .slice()
        .sort((a, b) => str(b.shippedOn).localeCompare(str(a.shippedOn)));
    const notesThisWeek = notes.filter((n) => n.shippedOn >= thisStart && n.shippedOn <= today);
    const featuresFallback = notesThisWeek.length === 0;
    const featureCandidates = featuresFallback ? notes.filter((n) => n.shippedOn.slice(0, 7) === period && n.shippedOn <= today) : notesThisWeek;
    // Reader favorites (Dan, 2026-12-23): the features readers try most lead.
    // Only reorders the candidates above, so nothing unpublished can appear;
    // with too little data it is the newest-first order unchanged.
    const featuresRankedByReaders = usableReaderStats(readerStats, now);
    const features = rankFeaturesByReaderInterest(featureCandidates, readerStats, { now })
        .slice(0, 6)
        .map((n) => ({
            id: str(n.id),
            title: stripMagazineDashes(n.title),
            summary: stripMagazineDashes(n.summary),
            writeup: stripMagazineDashes(n.writeup || ''),
            area: stripMagazineDashes(n.area || 'Smarter.Poker'),
            path: safeUrl(n.path) || '/hub',
            dayLabel: shortDayLabel(n.shippedOn),
        }));

    const videos = rows
        .filter((r) => r.section === 'video_highlight' && inThisWeek(itemDay(r)))
        .sort(byScoreThenNewest)
        .filter((r) => firstSeen(r.headline))
        .slice(0, 3)
        .map((r) => ({
            id: str(r.id || r.source_id),
            headline: stripMagazineDashes(r.headline),
            source: stripMagazineDashes(r.deck || meta(r).sourceName || ''),
            imageUrl: isFallbackImage(r.vaulted_image_url) ? '' : safeUrl(r.vaulted_image_url),
            url: safeUrl(meta(r).watchPath || r.canonical_url),
        }));

    const seenSeries = new Set();
    const series = rows
        .filter((r) => r.section === 'series_calendar')
        .map((r) => {
            const m = meta(r);
            const start = str(m.startDate).slice(0, 10);
            const end = str(m.endDate || m.startDate).slice(0, 10);
            return { r, m, start, end };
        })
        .filter(({ start, end }) => /^\d{4}-\d{2}-\d{2}$/.test(start) && start <= nextEnd && (end || start) >= nextStart)
        .sort((a, b) => a.start.localeCompare(b.start) || (Number(b.r.editorial_score) || 0) - (Number(a.r.editorial_score) || 0))
        .filter(({ r, m }) => {
            const k = `${dedupeKey(r.headline)}::${dedupeKey(m.venueName || '')}`;
            if (seenSeries.has(k)) return false;
            seenSeries.add(k);
            return true;
        })
        .slice(0, 10)
        .map(({ r, m, start, end }) => ({
            id: str(r.id || r.source_id),
            name: stripMagazineDashes(r.headline),
            venue: stripMagazineDashes(m.venueName || ''),
            place: [m.city, m.state].filter(Boolean).map((x) => stripMagazineDashes(x)).join(', '),
            gameType: stripMagazineDashes(m.gameType || ''),
            start,
            end: end && end !== start ? end : '',
            dateLabel: end && end !== start ? rangeLabel(start, end) : shortDayLabel(start),
            url: seriesUrl(r.canonical_url),
        }));

    return {
        generatedAt: now.toISOString(),
        timeZone: WEEK_BOARD_TIME_ZONE,
        today,
        issue: {
            period,
            periodLabel: formatPeriodLabel(period),
            nextIssueDateLabel: nextIssueDateLabel(period),
        },
        thisWeek: {
            start: thisStart,
            end: today,
            rangeLabel: rangeLabel(thisStart, today),
            news,
            results,
            features,
            featuresFallback,
            featuresRankedByReaders,
            videos,
        },
        nextWeek: {
            start: nextStart,
            end: nextEnd,
            rangeLabel: rangeLabel(nextStart, nextEnd),
            series,
        },
    };
}

/**
 * Server loader shared by the API and the Live Edition page: reads the vault
 * rows the board needs and builds it.
 */
export async function loadWeekBoard(sb, { now = new Date(), registry = RELEASE_NOTES, readerStats } = {}) {
    const periods = weekBoardPeriods(now);
    let vaultItems = [];
    try {
        const { data } = await sb
            .from('magazine_vault_items')
            .select('id, issue_period, section, source_type, source_id, headline, deck, body_text, author_byline, canonical_url, vaulted_image_url, editorial_score, is_excluded, metadata_json, captured_at')
            // in-list: exactly two issue periods (this month and next)
            .in('issue_period', periods.slice(0, 2))
            .eq('is_excluded', false)
            .order('editorial_score', { ascending: false })
            .limit(1500);
        vaultItems = Array.isArray(data) ? data : [];
    } catch {
        vaultItems = [];
    }
    const releaseNotes = mergeReleaseNotes(registry, releaseNotesFromVault(vaultItems));
    // The cached reader numbers: one small row the daily refresh writes, never a live analytics query.
    const stats = readerStats === undefined ? await readStoredReaderStats(sb) : readerStats;
    return buildWeekBoard({ vaultItems, releaseNotes, now, readerStats: stats });
}
