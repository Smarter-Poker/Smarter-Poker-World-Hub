/**
 * Server-side data for the public poker series pages.
 *
 * DISCOVERABILITY (2026-09-18). /hub/series/[id] fetched everything in the
 * browser, so the server HTML a crawler reads was the LOADING branch: the
 * placeholder title "Poker Series Details", the placeholder site
 * description, `noindex, nofollow`, and about 75 words of chrome. The
 * sitemap lists 246 of these pages, a fifth of every URL it offers, so a
 * fifth of the crawl budget was spent on pages that load and then tell the
 * crawler to go away. Measured live on 2026-09-18 before this change.
 *
 * The head is now rendered on the server from the same public API the
 * browser uses, so the series' own name, venue, dates and stakes are in the
 * HTML and the page is indexable. A series that does not exist is a real
 * 404 and stays out of the index; an API that cannot answer is a 503, so a
 * crawler comes back rather than indexing a spinner.
 *
 * This is the pattern already proven on /hub/commander/venues/[id].
 */
import { firstThatFits } from '../seo/titleFit.js';
import { deriveEventEndDate, deriveOfferValidFrom } from '../seo/eventSchemaHelpers.mjs';
import { eventChange, isHiddenListing, venueEventLocation, venuePageUrl } from './eventSchema.mjs';
import {
  buildSeriesFaqJsonLd,
  buildSeriesSpeakableJsonLd,
} from './venueAeo.mjs';
import { resolveSeriesWikidataLinks } from '../seo/wikidataRegistry.mjs';
import {
  buildSeriesMetaDescription,
  buildSeriesSubEventSchema,
} from '../seo/seriesEventSchema.mjs';
import { isSyntheticTestSeries } from './seriesRouteIdentity.mjs';

const TIMEOUT_MS = 10000;

// ── Where a server render may call this app's own API ──────────────────────
// Security review F6.2 (2026-12-08). The old pattern also accepted
// <anything>-smarter-poker.vercel.app, a name any Vercel customer can register
// as a project domain, and localhost in production. A host taken from request
// headers is now accepted only when it is smarter.poker or one of its
// subdomains, this deployment's own URL as the platform states it (VERCEL_URL,
// VERCEL_BRANCH_URL), or, outside production, localhost.
const SITE_HOST_RE = /^(?:[a-z0-9-]+\.)?smarter\.poker$/i;
const LOCAL_HOST_RE = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;
const DEFAULT_SITE_ORIGIN = 'https://smarter.poker';

function platformHosts() {
  return [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .map((value) => String(value || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim().toLowerCase())
    .filter(Boolean);
}

function isAllowedSsrHost(host) {
  if (!host || typeof host !== 'string') return false;
  const trimmed = host.split(',')[0].trim().toLowerCase();
  if (!trimmed) return false;
  if (SITE_HOST_RE.test(trimmed)) return true;
  if (process.env.NODE_ENV !== 'production' && LOCAL_HOST_RE.test(trimmed)) return true;
  return platformHosts().includes(trimmed);
}

export function isAllowedSsrOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (process.env.SITE_ORIGIN && origin === process.env.SITE_ORIGIN) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return isAllowedSsrHost(parsed.host);
  } catch {
    return false;
  }
}

/**
 * The origins the internal SSR token may be sent to. Every one comes from
 * server configuration, never from a request header: the production site,
 * SITE_ORIGIN, and this deployment's own platform URL.
 */
export function internalSsrOrigins() {
  const origins = new Set([DEFAULT_SITE_ORIGIN, 'https://www.smarter.poker']);
  if (process.env.SITE_ORIGIN) {
    try {
      origins.add(new URL(process.env.SITE_ORIGIN).origin);
    } catch { /* an unparseable SITE_ORIGIN names no origin */ }
  }
  for (const host of platformHosts()) origins.add(`https://${host}`);
  return origins;
}

/** True only when `origin` is exactly one of this app's own fixed origins. */
export function isInternalSsrOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  try {
    return internalSsrOrigins().has(new URL(origin).origin);
  } catch {
    return false;
  }
}

/** Must match INTERNAL_SSR_TOKEN_LABEL in src/lib/apiRateLimit.js. */
export const INTERNAL_SSR_TOKEN_LABEL = 'sp-internal-ssr:v1';

/**
 * The rate-limit bypass token for a loopback call, or null when it cannot be
 * built. It is an HMAC of a constant keyed with INTERNAL_SSR_TOKEN (or
 * CRON_SECRET when that is unset), so the header carries no part of any
 * secret, and nothing is derived from the service-role key. Web Crypto is used
 * because this module is also bundled for the browser, where both variables
 * are absent and the answer is null.
 */
export async function internalSsrToken() {
  const secret = (typeof process !== 'undefined' && (process.env.INTERNAL_SSR_TOKEN || process.env.CRON_SECRET)) || '';
  if (secret.length < 16 || !globalThis.crypto?.subtle) return null;
  try {
    const encoder = new TextEncoder();
    const key = await globalThis.crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(INTERNAL_SSR_TOKEN_LABEL));
    return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/**
 * Request headers for an internal SSR loopback call. This never carries the
 * bypass token: fetchSeries adds it, and only for one of internalSsrOrigins().
 */
export function buildSsrHeaders(req) {
  const headers = { accept: 'application/json', 'User-Agent': 'sp-ssr' };
  const clientIp = req?.headers?.['x-real-ip'] || req?.headers?.['x-forwarded-for'];
  if (clientIp) {
    const ip = String(clientIp).split(',')[0].trim();
    headers['x-real-ip'] = ip;
    headers['x-forwarded-for'] = ip;
  }
  return headers;
}

/** Absolute origin for a same-origin API call from getServerSideProps. */
export function originFrom(req) {
  if (process.env.SITE_ORIGIN) return process.env.SITE_ORIGIN;
  const rawHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  if (!isAllowedSsrHost(rawHost)) return DEFAULT_SITE_ORIGIN;
  const isLocal = LOCAL_HOST_RE.test(rawHost);
  const rawProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const proto = isLocal ? (rawProto === 'https' ? 'https' : 'http') : 'https';
  return `${proto}://${rawHost}`;
}

/** Props must be JSON: every field is a string, a number, or null (never undefined). */
export function toSeoSeries(raw) {
  if (!raw || typeof raw !== 'object' || raw.id === undefined || raw.id === null || isHiddenListing(raw)) return null;
  const change = eventChange(raw);
  const s = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  const publicText = (x) => {
    const value = s(x);
    return value && !/^(unknown|various|unnamed|n\/?a|tbd|tba|none|null|undefined|-+)$/i.test(value)
      ? value
      : null;
  };
  const n = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  // Some scraped parent rows omit their venue even though every child event
  // records it. Use that source evidence only when the nonempty values agree;
  // a multi-venue tour must not inherit an arbitrary stop as its location.
  const unanimousEventText = (field) => {
    const values = new Map();
    for (const event of Array.isArray(raw.events) ? raw.events : []) {
      if (isHiddenListing(event) || eventChange(event)) continue;
      const value = publicText(event?.[field]);
      if (value) values.set(value.toLocaleLowerCase('en-US'), value);
    }
    return values.size === 1 ? values.values().next().value : null;
  };
  const deriveVenueFromSeriesUid = (uid, name) => {
    const rawUid = s(uid);
    if (!rawUid) return null;
    const slug = rawUid.replace(/^(?:pa|hb|cm|sp)_/i, '').replace(/-(?:19|20)\d{2}(?:-\d{2})?$/, '');
    const nameSlug = String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!nameSlug || !slug.startsWith(`${nameSlug}-`)) return null;
    const tail = slug.slice(nameSlug.length + 1).replace(/^-+|-+$/g, '');
    if (!tail || tail.length < 3) return null;
    const ACRONYMS = new Set(['tch', 'mgm', 'wsop', 'wpt', 'mspt', 'rgps', 'pgt', 'tx', 'nv', 'fl', 'ca', 'pa', 'oh', 'ok', 'md', 'nj', 'ny', 'mi', 'az', 'wa', 'la', 'mt', 'ar']);
    return tail
      .split('-')
      .filter(Boolean)
      .map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ');
  };
  const venueName =
    publicText(raw.venue_name) ||
    publicText(raw.venue) ||
    unanimousEventText('venue_name') ||
    deriveVenueFromSeriesUid(raw.series_uid, raw.name);
  const city = publicText(raw.city) || unanimousEventText('city');
  const state = publicText(raw.state) || unanimousEventText('state');
  return {
    id: String(raw.id),
    ...(change ? { eventStatus: change } : {}),
    name: s(raw.name),
    venueName,
    city,
    state,
    location: publicText(raw.location) || [city, state].filter(Boolean).join(', ') || null,
    startDate: s(raw.start_date),
    endDate: s(raw.end_date),
    mainEventBuyin: n(raw.main_event_buyin),
    mainEventGuaranteed: n(raw.main_event_guaranteed),
    // A scraped series often carries total_events: 0 with a real
    // events_count; take whichever actually counts events.
    totalEvents: Math.max(n(raw.total_events) ?? 0, n(raw.events_count) ?? 0),
    seriesType: s(raw.series_type),
    logoUrl: s(raw.logo_url),
    // The identity the two legacy tables share. seriesRouteIdentity.mjs
    // already states that tournament_series is the public route identity and
    // poker_series only supplies fresher metadata; this is what lets a
    // duplicate route point at the primary one (AEO phase 3, 2026-09-18).
    seriesUid: s(raw.series_uid),
    // The room the series row names. Only an id: the page's server props
    // resolve it to the listed room's facts (venueSchemaFactsServer.mjs)
    // and leave venueFacts unset when the room is not listed.
    sourceVenueId: Number.isSafeInteger(raw.venue_id) && raw.venue_id > 0 ? raw.venue_id : null,
    canonicalId: null,
    // THE SCHEDULE (AEO phase 3, 2026-09-19). Measured on production, every
    // one of the 225 series pages served about 139 words and the sentence
    // "Loading Series Details...", under copy that promised "The Full
    // Schedule, Buy-Ins, Guarantees And Results ... Are Listed Below". The
    // events were in the API response the server was already awaiting and
    // this function was dropping them on the floor.
    events: change ? [] : toSeoEvents(raw.events),
  };
}

/**
 * The cap is the page, not the data: the largest series in the directory
 * publishes 182 events and the median publishes 12, so a hundred rows
 * carries every series but one in full and keeps that one from doubling the
 * document. The page says when it has shown fewer than it holds.
 */
export const SEO_EVENT_LIMIT = 100;

export function toSeoEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const s = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  const n = (x) => {
    const value = typeof x === 'string' ? Number(x) : x;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  };
  return raw
    .filter(event => !isHiddenListing(event) && !eventChange(event))
    .map((event) => ({
      name: s(event?.event_name) || s(event?.tournament_name),
      number: s(event?.event_number) || s(event?.series_event_number),
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(event?.start_date ?? '')) ? event.start_date : null,
      startTime: /^\d{2}:\d{2}/.test(String(event?.start_time ?? '')) ? String(event.start_time).slice(0, 5) : null,
      buyin: n(event?.buy_in),
      guarantee: n(event?.guarantee),
      game: s(event?.game_type),
      flight: s(event?.flight),
    }))
    .filter((event) => event.name)
    .sort((a, b) => String(a.startDate || '9999').localeCompare(String(b.startDate || '9999'))
      || String(a.startTime || '').localeCompare(String(b.startTime || '')))
    .slice(0, SEO_EVENT_LIMIT);
}

/**
 * Edge Cache-Control for a series page that rendered. A series whose end date
 * is more than a day in the past no longer changes, so it is cached for 30
 * days; anything current, upcoming or undated keeps the short window.
 */
export const SERIES_CACHE_ACTIVE = 'public, s-maxage=300, stale-while-revalidate=600';
export const SERIES_CACHE_CONCLUDED = 'public, s-maxage=2592000, stale-while-revalidate=86400';
export function seriesCacheControl(series, nowMs = Date.now()) {
  const end = String(series?.endDate ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return SERIES_CACHE_ACTIVE;
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(endMs)) return SERIES_CACHE_ACTIVE;
  return nowMs - endMs > 2 * 24 * 60 * 60 * 1000 ? SERIES_CACHE_CONCLUDED : SERIES_CACHE_ACTIVE;
}

/** A series with no name or a synthetic test fixture has nothing to index. */
export function isPublicSeries(v) {
  return !!v && !!v.name && !isSyntheticTestSeries(v);
}

/**
 * Resolves to { series, status }: 'ok', 'gone' (the API answered 410: deliberately removed), 'not-found' (the API answered 404 or
 * 400, or the id is not a series id) or 'unavailable' (anything else: the API
 * did not answer, rate limited, or failed).
 *
 * The difference matters more than it looks. 'not-found' makes the page send
 * a 404, and a 404 is a statement that the page does not exist, made to
 * something that will believe it and cache it.
 */
export async function fetchSeries(id, origin) {
  if (!/^[A-Za-z0-9_:-]{1,64}$/.test(String(id ?? ''))) return { series: null, status: 'not-found' };
  const safeOrigin = isAllowedSsrOrigin(origin) ? origin : 'https://smarter.poker';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const headers = buildSsrHeaders(undefined);
    // The bypass token goes only to this app's own fixed origin. An origin
    // that merely passed the host allowlist gets the request without it.
    if (isInternalSsrOrigin(safeOrigin)) {
      const token = await internalSsrToken();
      if (token) headers['x-sp-internal-ssr'] = token;
    }
    const res = await fetch(`${safeOrigin}/api/poker/series?id=${encodeURIComponent(id)}`, {
      signal: ctrl.signal,
      headers,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const series = data?.success ? toSeoSeries(data.data) : null;
    if (series) return { series, status: 'ok' };
    // ONLY THE API SAYING SO MEANS NOT FOUND (AEO phase 3, 2026-09-19).
    //
    // This used to treat any `success: false` body as a missing series,
    // whatever the status code carried it. The rate limiter answers 429 with
    // `{ success: false, error: 'Too many requests' }` and every 5xx in this
    // API does the same, so a page that exists could be declared missing by a
    // response that said nothing of the kind. The page then sent a 404, and
    // the 404 was cached.
    //
    // Measured on production: /hub/series/5001217, /5001220, /5001228 and
    // /5001254 all answered 404 from the edge with x-vercel-cache: HIT while
    // the same URL with a cache busting parameter answered 200, and the API
    // answered 200 for every one of them.
    if (res.status === 410) {
      return { series: null, status: 'gone' };
    }
    if (res.status === 404 || res.status === 400) {
      return { series: null, status: 'not-found' };
    }
    return { series: null, status: 'unavailable' };
  } catch {
    return { series: null, status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const SHORT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/** Compact SERP-friendly range: "Aug 26-Sep 7, 2026" or "Aug 2026", or null. */
export function formatShortRange(startDate, endDate) {
  const part = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
    if (!m) return null;
    const month = SHORT_MONTHS[Number(m[2]) - 1];
    return month ? { month, day: String(Number(m[3])), year: m[1] } : null;
  };
  const a = part(startDate);
  const b = part(endDate);
  if (!a && !b) return null;
  if (!b || !a) {
    const one = a || b;
    return `${one.month} ${one.day}, ${one.year}`;
  }
  if (a.year === b.year && a.month === b.month && a.day === b.day) return `${a.month} ${a.day}, ${a.year}`;
  if (a.year === b.year && a.month === b.month) return `${a.month} ${a.day}-${b.day}, ${a.year}`;
  if (a.year === b.year) return `${a.month} ${a.day}-${b.month} ${b.day}, ${a.year}`;
  return `${a.month} ${a.year}-${b.month} ${b.year}`;
}

/** "February 25 to March 31, 2026", or a single date, or null. */
export function formatRange(startDate, endDate) {
  const part = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
    if (!m) return null;
    const month = MONTHS[Number(m[2]) - 1];
    return month ? { month, day: String(Number(m[3])), year: m[1] } : null;
  };
  const a = part(startDate);
  const b = part(endDate);
  if (!a && !b) return null;
  if (!b || !a) {
    const one = a || b;
    return `${one.month} ${one.day}, ${one.year}`;
  }
  if (a.year === b.year && a.month === b.month && a.day === b.day) return `${a.month} ${a.day}, ${a.year}`;
  if (a.year === b.year) return `${a.month} ${a.day} to ${b.month} ${b.day}, ${b.year}`;
  return `${a.month} ${a.day}, ${a.year} to ${b.month} ${b.day}, ${b.year}`;
}

/**
 * The scraped rows often fold the venue into the city ("Venetian Las Vegas
 * Las Vegas" for the Venetian in Las Vegas), so composing venue + city
 * blindly reads "Venetian Las Vegas in Venetian Las Vegas Las Vegas". Strip
 * the venue out of the city before composing, and fall back cleanly when
 * nothing useful is left.
 */
export function cityWithoutVenue(city, venueName) {
  if (!city) return null;
  if (!venueName) return city;
  const cleaned = city.replace(new RegExp(venueName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
  const trimmed = cleaned.replace(/\s+/g, ' ').replace(/^[\s,–-]+|[\s,–-]+$/g, '');
  return trimmed || null;
}

/**
 * The scrapers write the literal string "Unknown" (and a few of its
 * cousins) into venue and city when the source page did not say. Twelve
 * series titles shipped "... At Unknown" to production because of it, which
 * is worse than saying nothing (AEO phase 3, 2026-09-18).
 */
const PLACEHOLDER = /^(unknown|unnamed|n\/?a|tbd|tba|none|null|undefined|-+)$/i;
export function realPlace(text) {
  const t = typeof text === 'string' ? text.trim() : '';
  return t && !PLACEHOLDER.test(t) ? t : null;
}

export function seriesPlace(v) {
  const venueName = realPlace(v.venueName);
  const city = cityWithoutVenue(realPlace(v.city), venueName);
  const state = realPlace(v.state);
  if (venueName && city) return `${venueName} in ${city}${state ? `, ${state}` : ''}`;
  if (venueName) return `${venueName}${state ? `, ${state}` : ''}`;
  if (city) return `${city}${state ? `, ${state}` : ''}`;
  return realPlace(v.location);
}

/**
 * AEO phase 3 (2026-09-18): this was one template, `${name} At ${place}`,
 * with nothing measuring it. 162 of the 246 series pages in the sitemap
 * rendered past what a result shows, the worst at 111 characters, and a
 * result cut the end, which is where the venue was. Twelve said
 * "At Unknown" because the scraper writes that word into the venue column.
 *
 * The name alone is always kept; the venue is added where it fits.
 */
export function seriesHeading(v) {
  const name = typeof v?.name === 'string' ? v.name.trim() : '';
  if (!name) return '';
  const venue = realPlace(v?.venueName || v?.venue_name || v?.venue);
  if (venue && !name.toLowerCase().includes(venue.toLowerCase())) {
    return `${name} At ${venue}`;
  }
  const city = cityWithoutVenue(realPlace(v?.city), venue);
  const state = realPlace(v?.state);
  const place = [city, state].filter(Boolean).join(', ');
  if (place && !name.toLowerCase().includes(place.toLowerCase())) {
    return `${name} (${place})`;
  }
  return name;
}

export function seriesTitle(v) {
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const venue = realPlace(v.venueName);
  const city = cityWithoutVenue(realPlace(v.city), venue);
  const shortRange = formatShortRange(v.startDate, v.endDate);
  const monthYear = /^\d{4}-\d{2}-\d{2}$/.test(String(v.startDate ?? ''))
    ? `${SHORT_MONTHS[Number(String(v.startDate).slice(5, 7)) - 1]} ${String(v.startDate).slice(0, 4)}`
    : null;
  return firstThatFits([
    venue ? `${name} At ${venue}` : null,
    city ? `${name} At ${city}` : null,
    !venue && !city && shortRange ? `${name} (${shortRange})` : null,
    !venue && !city && monthYear ? `${name} (${monthYear})` : null,
    name,
  ].filter(Boolean));
}

/**
 * A meta description Google will not truncate. The first sentence (what and
 * where and when) is always kept; the optional sentences are added while
 * they fit inside DESCRIPTION_MAX, so a long series name never pushes the
 * useful part out of the snippet.
 */
export const DESCRIPTION_MAX = 160;

export function seriesDescription(v) {
  const change = eventChange(v);
  if (change) return `${v.name} Has Been ${change === 'EventCancelled' ? 'Cancelled' : 'Postponed'}.`;
  return buildSeriesMetaDescription(v, v?.events || [], { maxLength: 158 });
}

/**
 * The URL this series should be indexed at. When the same series_uid is also
 * held in tournament_series, that row owns the route: reconcileTournament-
 * SeriesEvidence in seriesRouteIdentity.mjs is explicit that poker_series
 * may replace metadata but never the public route identity. The duplicate
 * page then points its canonical here rather than declaring itself the
 * original, so the two stop competing (AEO phase 3, 2026-09-18).
 */
export function seriesPath(v) {
  return `/hub/series/${v?.canonicalId ?? v.id}`;
}

/** The URL this exact record is served at, duplicate or not. */
export function seriesSelfPath(v) {
  return `/hub/series/${v.id}`;
}

/**
 * Dynamic OpenGraph share card image URL for a series.
 * Generates an authoritative 1200x630 card via /api/og/series-card.
 */
export function seriesOgImage(v) {
  if (!v || !v.id) return null;
  const params = new URLSearchParams();
  params.set('id', String(v.id));
  if (v.name) params.set('name', String(v.name));
  if (v.venueName) params.set('venue', String(v.venueName));
  if (v.city) params.set('city', String(v.city));
  if (v.state) params.set('state', String(v.state));
  if (v.totalEvents) params.set('events', String(v.totalEvents));
  if (v.mainEventBuyin) params.set('buyin', String(v.mainEventBuyin));
  if (v.mainEventGuaranteed) params.set('guarantee', String(v.mainEventGuaranteed));
  const range = formatRange(v.startDate, v.endDate);
  if (range) params.set('dates', range);
  if (v.logoUrl) params.set('logo', String(v.logoUrl));
  return `https://smarter.poker/api/og/series-card?${params.toString()}`;
}


/**
 * A series is a real world event, and until now these 246 pages carried no
 * structured data at all. Only fields the record actually has are emitted:
 * an Event without a startDate or a location is worse than no Event, and a
 * guessed one is worse still.
 */
export function seriesSchema(v) {
  if (!v || isHiddenListing(v) || isHiddenListing(v.venueFacts)) return [];
  const change = eventChange(v);
  const site = 'https://smarter.poker';
  const path = seriesPath(v);
  const url = `${site}${path}`;
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const venue = realPlace(v.venueName);
  const city = cityWithoutVenue(realPlace(v.city), venue);
  const state = realPlace(v.state);

  const trail = [
    ['Smarter.Poker', '/'],
    ['Hub', '/hub'],
    // The directory that actually lists every series, not the Poker Near Me
    // tab of the same name: the tab is the near-you view and the trail should
    // climb to the index (AEO phase 3, 2026-09-19).
    ['Poker Series', '/hub/poker-series'],
    // The state crumb names the Poker Near Me state directory, which answers
    // 404 when it lists no rooms there. The series page's server props set
    // stateDirectoryPath only when that directory has rooms (live SEO
    // contract, 2026-11-28: a Missouri series' breadcrumb pointed at a 404),
    // so without it the trail skips the state rather than citing a dead page.
    ...(state && typeof v.stateDirectoryPath === 'string' && v.stateDirectoryPath
      ? [[state.toUpperCase(), v.stateDirectoryPath]]
      : []),
    ...(v.venueId ? [[venue || 'Venue', `/hub/venues/${encodeURIComponent(String(v.venueId))}`]] : []),
    [name || 'Series', path],
  ];

  const nodes = [
    {
      '@type': 'WebPage',
      '@id': `${url}#page`,
      url,
      name: `${seriesTitle(v)} | Smarter.Poker`,
      description: seriesDescription(v),
      isPartOf: { '@id': `${site}/#website` },
      breadcrumb: { '@id': `${url}#breadcrumb` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: trail.map(([itemName, itemPath], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: itemName,
        item: `${site}${itemPath}`,
      })),
    },
  ];

  // schema.org requires a start date and a location on an Event. Without
  // both, the page is described honestly as a page and no Event is claimed.
  const place = venue || city || realPlace(v.location);
  if (v.startDate && place) {
    // The room runs the series: when the series names a listed room, that
    // room is the organizer and its full address is the location
    // (eventSchema.mjs, 2026-12-01). Smarter.Poker lists the series; it
    // does not organize it, so it is named only when no room is known.
    const facts = v.venueFacts && typeof v.venueFacts === 'object' ? v.venueFacts : null;
    const organizer = facts
      ? { '@type': 'Organization', name: venue || facts.name, url: venuePageUrl(facts.id) }
      : {
          '@type': 'Organization',
          name: 'Smarter.Poker',
          url: site,
        };
    const factLocation = facts ? venueEventLocation(facts, { name: place }) : null;

    const event = {
      '@type': 'EventSeries',
      '@id': `${url}#series`,
      name: name || undefined,
      url,
      startDate: v.startDate,
      endDate: deriveEventEndDate(v.startDate, v.endDate),
      eventStatus: 'https://schema.org/' + (change || 'EventScheduled'),
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      organizer,
      performer: {
        '@type': 'Organization',
        name: place || name || 'Smarter.Poker',
        url,
      },
      location: factLocation || {
        '@type': 'Place',
        name: place,
        ...((city || state) ? {
          address: {
            '@type': 'PostalAddress',
            ...(city ? { addressLocality: city } : {}),
            ...(state ? { addressRegion: state } : {}),
            addressCountry: 'US',
          },
        } : {}),
      },
      description: seriesDescription(v),
    };
    const wikidataLinks = resolveSeriesWikidataLinks(v);
    if (wikidataLinks.length > 0) {
      event.sameAs = wikidataLinks;
    }
    event.image = v.logoUrl || seriesOgImage(v);
    if (!change && v.mainEventBuyin) {
      event.offers = {
        '@type': 'Offer',
        name: 'Main Event Buy In',
        price: String(v.mainEventBuyin),
        priceCurrency: 'USD',
        url,
        availability: 'https://schema.org/InStock',
        validFrom: deriveOfferValidFrom(v.startDate),
      };
    }
    // EVERY EVENT WITH A DATE (capped at 25 via buildSeriesSubEventSchema for rich SERP JSON-LD).
    const published = !change && Array.isArray(v.events)
      ? v.events.filter(item => !isHiddenListing(item) && !eventChange(item)) : [];
    const subEvents = buildSeriesSubEventSchema(v, published, { maxEvents: 25, siteUrl: site });
    if (subEvents.length) event.subEvent = subEvents;

    nodes[0].about = { '@id': `${url}#series` };
    nodes.push(event);
  }

  const range = v.startDate && v.endDate
    ? `${v.startDate} to ${v.endDate}`
    : v.startDate || '';

  const faqNode = !change && buildSeriesFaqJsonLd(v, venue || place, range, url);
  if (faqNode) nodes.push(faqNode);
  nodes.push(buildSeriesSpeakableJsonLd(url));

  return nodes;
}
