/**
 * TOURNAMENT SERIES DETAIL PAGE
 * Series detail view with event schedule,
 * venue info, follow/share functionality, results & leaderboard,
 * and activity feed.
 */

import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import Head from 'next/head';
import { resolveVenueTimeZone } from '../../../src/components/poker-near-me/pnm-utils';
import { qualifiedScheduleZone, scheduleDateStatus } from '../../../src/lib/poker-near-me/scheduleTemporal.mjs';
import SEOHead from '../../../src/components/seo/SEOHead';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import SmarterConversionCta from '../../../src/components/seo/SmarterConversionCta';
import { PokerNearMePanelShell, PokerNearMeConsoleIcon } from '../../../src/components/poker-near-me/PokerNearMeConsole';
import useHasMounted from '../../../src/hooks/useHasMounted';
import {
  buildSeriesIcs,
  buildSingleEventIcs,
  buildGoogleCalendarUrl,
} from '../../../src/lib/poker-near-me/calendarExport.mjs';
import { formatPokerMoney, inferCurrencyForEvent } from '../../../src/lib/poker-near-me/currencyFormat.mjs';
import FestivalItineraryBuilder from '../../../src/components/poker-near-me/FestivalItineraryBuilder';
import FestivalBudgetEstimator from '../../../src/components/poker-near-me/FestivalBudgetEstimator';
import SeriesOrganizerCrewBridge from '../../../src/components/poker-series/SeriesOrganizerCrewBridge';
import SkipToMainLink from '../../../src/components/poker-near-me/SkipToMainLink';
import PrintScheduleButton from '../../../src/components/poker-near-me/PrintScheduleButton';
import TournamentValueBadges from '../../../src/components/poker-near-me/TournamentValueBadges';
import VenueOfflineBanner from '../../../src/components/poker-near-me/VenueOfflineBanner';
import { getItineraryEventKey } from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import { readPnmOfflineCache, writePnmOfflineCache, isBrowserOffline } from '../../../src/lib/poker-near-me/offlineCache';
import {
  fetchSeries,
  formatRange,
  isPublicSeries,
  originFrom,
  seriesCacheControl,
  seriesDescription,
  seriesHeading,
  seriesPath,
  seriesPlace,
  seriesSchema,
  seriesTitle,
  seriesOgImage,
  toSeoSeries,
} from '../../../src/lib/poker-near-me/seriesSeo.mjs';
import {
  canonicalSeriesRouteId,
  isPokerSeriesRouteId,
  isServableSeriesParentEvidence,
  isSyntheticTestSeries,
  toPokerSeriesRouteId,
  tournamentSeriesIdFromPointerUid,
} from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import {
  buildSeriesFactKernel,
  buildSeriesPaaQuestions,
} from '../../../src/lib/poker-near-me/venueAeo.mjs';
import { seriesHeadlineFigures } from '../../../src/lib/poker-near-me/seriesHeadline.mjs';
import {
  buildSeriesMetaDescription,
  buildSeriesSubEventSchema,
} from '../../../src/lib/seo/seriesEventSchema.mjs';
import Link from 'next/link';
import { useState, useEffect, Fragment, useRef, useCallback } from 'react';
import useSWR from 'swr';
import { detailSnapshot } from '../../../src/lib/poker-near-me/detailSnapshot.mjs';
import { useRouter } from 'next/router';
import { eventBus } from '../../../src/engine/EventBus';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../src/components/poker-near-me/PnmImageHeader';
import PokerIdentityMark from '../../../src/components/poker-near-me/PokerIdentityMark';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import { formatGameType, decodeHtml } from '../../../src/utils/pokerFormatters';
import useVenueRealtime from '../../../src/hooks/useVenueRealtime';
import { fetchPokerSeriesJson } from '../../../src/lib/poker-near-me/seriesClientCache.mjs';

// Tour badge color mapping
const TOUR_COLORS = {
  'WSOP': { bg: 'linear-gradient(135deg, #0284c7, #0c4a6e)', text: '#fff', border: '#38bdf8' },
  'WPT': { bg: 'linear-gradient(135deg, #dc2626, #991b1b)', text: '#fff', border: '#dc2626' },
  'WSOPC': { bg: 'linear-gradient(135deg, #1d4ed8, #1e3a8a)', text: '#fff', border: '#60a5fa' },
  'MSPT': { bg: 'linear-gradient(135deg, #1e40af, #1e3a8a)', text: '#fff', border: '#3b82f6' },
  'RGPS': { bg: 'linear-gradient(135deg, #398acc, #2e6ea3)', text: '#fff', border: '#46aafb' },
  'PGT': { bg: 'linear-gradient(135deg, #0f766e, #115e59)', text: '#fff', border: '#2dd4bf' },
  'EPT': { bg: 'linear-gradient(135deg, #0ea5e9, #0369a1)', text: '#fff', border: '#38bdf8' },
  'LAPC': { bg: 'linear-gradient(135deg, #e11d48, #12709f)', text: '#fff', border: '#fb7185' },
  'SHRPO': { bg: 'linear-gradient(135deg, #0369a1, #075985)', text: '#fff', border: '#38bdf8' },
  'default': { bg: 'linear-gradient(135deg, #374151, #1f2937)', text: '#fff', border: '#4b5563' },
};

// Series type styling
const SERIES_TYPE_COLORS = {
  major: { bg: '#00D4FF', text: '#000' },
  circuit: { bg: '#60a5fa', text: '#000' },
  regional: { bg: '#38bdf8', text: '#000' },
  'mid-major': { bg: '#8dccff', text: '#000' },
  weekly: { bg: '#94a3b8', text: '#000' },
};

const ACTIVITY_TYPE_COLORS = {
  update: { bg: 'rgba(96, 165, 250, 0.15)', text: '#60a5fa', border: 'rgba(96, 165, 250, 0.3)' },
  announcement: { bg: 'rgba(0, 212, 255, 0.15)', text: '#00D4FF', border: 'rgba(0, 212, 255, 0.3)' },
  promotion: { bg: 'rgba(141, 204, 255, 0.15)', text: '#8dccff', border: 'rgba(141, 204, 255, 0.3)' },
  result: { bg: 'rgba(56, 189, 248, 0.15)', text: '#38bdf8', border: 'rgba(56, 189, 248, 0.3)' },
};

const PODIUM_COLORS = {
  1: '#00D4FF',
  2: '#c0c0c0',
  3: '#3299cd',
};

function formatDateRange(startDate, endDate) {
  if (!startDate) return 'TBD';
  const startMs = Date.parse(startDate + 'T00:00:00');
  if (isNaN(startMs)) return startDate; // Gracefully handle unparseable
  const start = new Date(startMs);
  const endMs = endDate ? Date.parse(endDate + 'T00:00:00') : startMs;
  const end = !isNaN(endMs) && endDate ? new Date(endMs) : null;

  const startMonth = start.toLocaleDateString('en-US', { month: 'short' });
  const startDay = start.getDate();
  const startYear = start.getFullYear();

  if (!end) return startMonth + ' ' + startDay + ', ' + startYear;

  const endMonth = end.toLocaleDateString('en-US', { month: 'short' });
  const endDay = end.getDate();
  const endYear = end.getFullYear();

  if (startYear === endYear && startMonth === endMonth) {
    return startMonth + ' ' + startDay + ' - ' + endDay + ', ' + startYear;
  }
  if (startYear === endYear) {
    return startMonth + ' ' + startDay + ' - ' + endMonth + ' ' + endDay + ', ' + startYear;
  }
  return startMonth + ' ' + startDay + ', ' + startYear + ' - ' + endMonth + ' ' + endDay + ', ' + endYear;
}

function formatMoney(amount, currency = 'USD') {
  if (typeof formatPokerMoney === 'function') {
    return formatPokerMoney(amount, { currency, freeLabel: 'Free', emptyLabel: 'N/A' });
  }
  if (amount === null || amount === undefined) return 'N/A';
  if (amount === 0) return 'Free';
  return '$' + Number(amount).toLocaleString('en-US');
}

function safeSeriesCurrency(item, fallback = 'USD') {
  return typeof inferCurrencyForEvent === 'function' ? inferCurrencyForEvent(item) : fallback;
}

function formatEventDate(dateStr) {
  if (!dateStr) return '';
  const ms = Date.parse(dateStr + 'T00:00:00');
  if (isNaN(ms)) return dateStr;
  const d = new Date(ms);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// Strip day-of-week + date + time text that the scraper embedded inside event_name.
// e.g. "$200 Monster Stack NLH Wednesday, October 1 10 a.m" → "$200 Monster Stack NLH"
// Also decodes HTML entities like &ndash; → –
function cleanEventName(raw) {
  if (!raw) return '';
  // Decode HTML entities first
  let name = raw
    .replace(/&ndash;/gi, '\u2013')
    .replace(/&mdash;/gi, '\u2014')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#([0-9]{1,7});/gi, (match, numStr) => String.fromCharCode(parseInt(numStr, 10)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (match, hexStr) => String.fromCharCode(parseInt(hexStr, 16)));
  // Pattern A (mid-string): "Apr 9 Thursday 6:15pm" / "Apr 10 Friday 11:15am"
  name = name.replace(/\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+\d{1,2}:\d{2}\s*(am|pm)/gi, '');
  // Pattern B (trailing full day+date): "Wednesday, October 1 10 a.m"
  name = name.replace(/\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+[A-Za-z]+\s+\d+([^$]*)$/i, '');
  name = name.replace(/\s+(Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+[A-Za-z]+\.?\s+\d+([^$]*)$/i, '');
  // Pattern C (standalone trailing time)
  name = name.replace(/\s+\d{1,2}:\d{2}\s*(am|pm|a\.m|p\.m)/i, '');
  name = name.replace(/\s+\d{1,2}\s*(a\.m|p\.m|am|pm)$/i, '');
  // Pattern D (trailing "Apr 8 Wednesday" — Month Day DayOfWeek at end without time)
  name = name.replace(/\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*$/i, '');
  // Pattern E: BUG FIX — name that STARTS WITH the date pattern (no leading text, so \s+ didn't match)
  // e.g. 'Apr 9 Thursday 6:15pm' or 'Apr 9 Thursday' when scraper produced a date-only string
  name = name.replace(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(\s+\d{1,2}:\d{2}\s*(am|pm))?\s*$/i, '');
  return name.trim();
}

// Extract start time that was embedded in event_name by the scraper.
// Returns formatted time string or empty string.
function extractTimeFromName(raw) {
  if (!raw) return '';
  // Match patterns like "10 a.m", "2 p.m", "10:30am", "2:00 PM"
  const m = raw.match(/\b(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?))/i);
  if (!m) return '';
  // Normalize: "10 a.m" → "10:00 AM", "2 p.m" → "2:00 PM"
  return m[1].replace(/\./g, '').replace(/\s/g, '').toUpperCase()
    .replace(/(\d+)([AP]M)$/, (_, h, ap) => h + ':00 ' + ap)
    .replace(/(\d+:\d+)([AP]M)$/, (_, t, ap) => t + ' ' + ap);
}

// Convert any time string (military "15:00:00" or arbitrary) to clean "3:00 PM" format
function format12HourTime(timeStr) {
  if (!timeStr) return '';
  const str = String(timeStr).trim();
  
  // If it already contains AM/PM, it's likely already formatted or extracted cleanly
  if (/am|pm/i.test(str)) return str.toUpperCase();
  
  // Handle military time from database (e.g. "15:00:00" or "15:00")
  const parts = str.split(':');
  if (parts.length >= 2) {
    let h = parseInt(parts[0], 10);
    const m = parts[1];
    if (!isNaN(h)) {
      const ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12;
      h = h ? h : 12; // the hour '0' should be '12'
      return `${h}:${m} ${ampm}`;
    }
  }
  return str;
}

// Derive short venue label for series with no recognized tour brand
function deriveDetailVenueBadge(series) {
  const tour = (series.tour || series.tour_code || '').toUpperCase();
  if (tour && TOUR_COLORS[tour]) return tour; // known brand
  // Try explicit venue fields
  const venue = (series.venue || series.venue_name || '').trim();
  if (venue) return venue.split(/\s+/).slice(0, 2).join(' ').toUpperCase().slice(0, 14);
  // city field often contains "VenueName CityName"
  const city = (series.city || '').trim();
  if (city) {
    const words = city.split(/\s+/);
    const vw = words.length >= 3 ? words.slice(0, 2) : words.slice(0, Math.max(1, words.length - 1));
    const b = vw.join(' ').toUpperCase().slice(0, 14);
    if (b.length >= 3) return b;
  }
  // Extract from series name
  const name = series.name || '';
  const STOP = /^(poker|series|championship|open|classic|tournament|cup|challenge|circuit|festival|main|event|invitational|showdown|spring|summer|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december|\d{4})$/i;
  const words = name.split(/\s+/);
  const si = words.findIndex(w => STOP.test(w));
  const vw = si > 0 ? words.slice(0, si) : words.slice(0, 2);
  return vw.join(' ').toUpperCase().slice(0, 14) || 'SERIES';
}

function deriveDetailCategory(series) {
  const st = series.series_type || '';
  if (st && st !== 'regional') {
    // capitalize known types
    return st.charAt(0).toUpperCase() + st.slice(1);
  }
  const n = ((series.name || '') + ' ' + (series.city || '')).toLowerCase();
  if (/\b(card house|card room|cardroom|lounge|poker room|poker lounge|tcl\b|tch\b|lodge|hustler|bay 101|kings|lucky hearts|peppermill|bicycle|commerce|garden|rivers casino|bestbet|parx|prime social|elite poker|live poker classic)\b/.test(n)) return 'Card Room';
  if (/\b(park|downs|kennel|track|meadow|racing|fairground)\b/.test(n)) return 'Card Room';
  if (/\b(charity|benefit|foundation)\b/.test(n)) return 'Charity';
  if (/\b(online|social club)\b/.test(n)) return 'Poker Club';
  return 'Casino';
}

function deriveDetailCategoryColor(series) {
  const cat = deriveDetailCategory(series);
  const cats = { 'Card Room': '#38bdf8', 'Charity': '#2dd4bf', 'Poker Club': '#06b6d4', 'Casino': '#60a5fa', 'Major': '#00D4FF', 'Circuit': '#3b82f6', 'Mid-Major': '#8dccff' };
  return cats[cat] || '#6b7280';
}
function timeAgo(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return diffMins + 'm ago';
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return diffHours + 'h ago';
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return diffDays + 'd ago';
  const diffMonths = Math.floor(diffDays / 30);
  return diffMonths + 'mo ago';
}

function getLocationParts(series) {
  // Handle both separate city/state fields and combined location string
  if (series.city && series.state) {
    return { city: series.city, state: series.state };
  }
  if (series.location) {
    const parts = series.location.split(',').map(p => p.trim());
    if (parts.length >= 2) {
      return { city: parts[0], state: parts[1] };
    }
    return { city: series.location, state: '' };
  }
  return { city: '', state: '' };
}

/**
 * The series itself is rendered on the server (discoverability, 2026-09-18).
 * Before this the server HTML was the loading branch: the placeholder title
 * "Poker Series Details", the placeholder site description, `noindex,
 * nofollow` and about 75 words of chrome — on 246 pages the sitemap offers,
 * a fifth of every URL in it. Events, results, followers and activity are
 * still fetched in the browser exactly as before; only the series' own
 * words are in the HTML now.
 */
/**
 * The tournament_series row that owns this series' route, when this record is
 * a poker_series duplicate of it (AEO phase 3, 2026-09-18).
 *
 * seriesRouteIdentity.mjs already states the rule: poker_series may supply
 * fresher metadata, never the public route identity. So a duplicate points
 * its canonical at the primary instead of both declaring themselves the
 * original. A lookup that cannot run leaves the page canonical to itself,
 * which is what it did before and is never worse than guessing.
 */
async function primarySeriesRouteId(series) {
  if (!series?.seriesUid) return null;
  if (!isPokerSeriesRouteId(Number(series.id))) return null;

  const pointsAt = tournamentSeriesIdFromPointerUid(series.seriesUid);

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = serviceRoleKeyOrNull('page:hub/series/[id]');
    if (!url || !key) return null;
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(url, key);

    // If seriesUid is a pointer to a tournament_series id, verify that the row
    // actually exists and is not suppressed before canonicalizing to it.
    // If no such row exists, the uid is a scraper ID (not a pointer) and must not 404.
    if (pointsAt !== null) {
      const { data: pointedRow } = await supabase
        .from('tournament_series')
        .select('id, is_suppressed')
        .eq('id', pointsAt)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        .limit(1)
        .maybeSingle();
      if (pointedRow && Number.isSafeInteger(Number(pointedRow.id)) && Number(pointedRow.id) > 0) {
        return String(pointedRow.id);
      }
    }

    const { data } = await supabase
      .from('tournament_series')
      .select('id, is_suppressed')
      .eq('series_uid', series.seriesUid)
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .limit(1)
      .maybeSingle();
    if (data && data.is_suppressed !== true) {
      const id = Number(data.id);
      if (Number.isSafeInteger(id) && id > 0) return String(id);
    }

    // The sitemap also collapses duplicate poker_series rows by uid. Keep
    // their page canonical in step with that rule, choosing the lowest
    // servable source id when no tournament_series parent owns the uid.
    const { data: pokerSeries } = await supabase
      .from('poker_series')
      .select('id, is_suppressed, data_quality, source_url, scrape_url, scrape_html_hash, scrape_timestamp, scrape_batch_id')
      .eq('series_uid', series.seriesUid)
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!pokerSeries || !isServableSeriesParentEvidence(pokerSeries)) return null;
    const routeId = toPokerSeriesRouteId(pokerSeries.id);
    return routeId === null ? null : String(routeId);
  } catch (e) {
    console.warn('[series] primary route lookup failed:', e?.message || e);
    return null;
  }
}

/**
 * THE STATE DIRECTORY LINK ONLY POINTS AT A PAGE THAT EXISTS (live SEO
 * contract, 2026-11-28). /hub/poker-near-me/in/<state> answers 404 when the
 * directory lists no rooms in that state, so a series in Missouri linked
 * every reader and crawler to a dead page. This asks the same directory
 * lookup, under the same rule the state page applies, and returns the path
 * only when that page has rooms to show. Any failure means no link.
 */
async function stateDirectoryPathFor(state) {
  if (typeof state !== 'string' || !/^[A-Za-z]{2}$/.test(state.trim())) return null;
  try {
    const { resolveStateSlug, fetchPokerVenueLocation } = await import('../../../src/lib/poker-near-me/locationPages');
    const resolved = resolveStateSlug(state.trim());
    if (!resolved) return null;
    const result = await fetchPokerVenueLocation({ state: resolved.code });
    return result?.venues?.length ? `/hub/poker-near-me/in/${resolved.slug}` : null;
  } catch (_) {
    return null;
  }
}

export async function getServerSideProps({ params, req, res }) {
  const requestedId = String(params?.id ?? '');
  if (requestedId === '[id]' || /^\[.+\]$/.test(requestedId.trim())) {
    return { redirect: { destination: '/hub/poker-series', permanent: true } };
  }
  const canonicalId = canonicalSeriesRouteId(requestedId);
  if (canonicalId && canonicalId !== requestedId) {
    return {
      redirect: {
        destination: `/hub/series/${canonicalId}`,
        permanent: true,
      },
    };
  }

  const { series: seoSeries, status } = await fetchSeries(params?.id, originFrom(req));
  if (seoSeries && isSyntheticTestSeries(seoSeries)) {
    res.statusCode = 410;
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    return { props: { seoSeries: null } };
  }
  if (seoSeries) {
    const primary = await primarySeriesRouteId(seoSeries);
    if (primary && primary !== String(seoSeries.id)) seoSeries.canonicalId = primary;
    seoSeries.stateDirectoryPath = await stateDirectoryPathFor(seoSeries.state);
    // The listed room's address and time zone for the event markup
    // (venueSchemaFactsServer.mjs); null keeps the city-only markup.
    const { fetchVenueSchemaFacts } = await import('../../../src/lib/poker-near-me/venueSchemaFactsServer.mjs');
    seoSeries.venueFacts = await fetchVenueSchemaFacts(seoSeries.sourceVenueId);
  }
  if (status === 'unavailable') {
    // The API did not answer: the browser still fetches as before, but a
    // crawler is told to come back rather than to index a spinner.
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '120');
  } else if (status === 'gone') {
    // Deliberately withdrawn: 410 tells crawlers to drop the URL. Kept to an
    // hour at the edge so a mistaken suppression is quickly recoverable.
    res.statusCode = 410;
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
  } else if (status === 'not-found') {
    // A 404 IS NOT CACHED THE WAY A PAGE IS (AEO phase 3, 2026-09-19).
    //
    // This used to fall through to the shared branch below, which sets
    // s-maxage=300 with stale-while-revalidate=600 and then the 404 status,
    // so a single bad lookup was published as "this page does not exist" for
    // five minutes and re-served stale for ten more. Measured on production,
    // four series pages were answering 404 from the edge with
    // x-vercel-cache: HIT and an age past four minutes, while the same URLs
    // with a cache busting parameter answered 200.
    //
    // A 404 still caches, because a genuinely missing id should not cost a
    // lookup on every bot that finds it, but for a minute and with no stale
    // window: a mistake clears itself instead of outliving its cause.
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'public, s-maxage=60');
  } else {
    res.setHeader('Cache-Control', seriesCacheControl(seoSeries));

    // LLM Raw Markdown Ingestion (Phase 3 of AEO)
    const acceptHeader = String(req?.headers?.accept || '');
    const reqUrl = String(req?.url || '');
    const isMarkdownRequested =
      acceptHeader.includes('text/markdown') ||
      reqUrl.includes('format=md') ||
      reqUrl.includes('.md');
    if (isMarkdownRequested && isPublicSeries(seoSeries)) {
      const { renderSeriesMarkdown } = await import('../../../src/lib/seo/markdownIngestion.mjs');
      const canonicalSeriesUrl = `https://smarter.poker/hub/series/${encodeURIComponent(String(seoSeries.id || requestedId))}`;
      const mdContent = renderSeriesMarkdown(seoSeries, {
        venueName: seoSeries.venueName || '',
        dateRange: formatRange(seoSeries.startDate, seoSeries.endDate),
        canonicalUrl: canonicalSeriesUrl,
      });
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.setHeader('Link', `<${canonicalSeriesUrl}>; rel="canonical"`);
      res.setHeader('Vary', 'Accept');
      res.write(mdContent);
      res.end();
      return { props: {} };
    }
  }
  return { props: { seoSeries } };
}

/**
 * One head for every branch, so the title, description and canonical are in
 * the server HTML whether the browser data has arrived or not. A series with
 * nothing to index (missing, or no name) stays out of the index.
 */
function SeriesStopDossierPanel({ record, eventCount = 0 }) {
  if (!record || !record.name) return null;
  const stopCode = String(record.id || '').trim();
  const tourLabel = String(record.tour || record.tour_code || record.tourCode || '').trim().toUpperCase();
  const hostVenue = record.venue || record.venueName || '';
  const placeLabel = [record.city, record.state].filter(Boolean).join(', ');
  const rangeLabel = formatDateRange(record.start_date || record.startDate, record.end_date || record.endDate);
  return (
    <PokerNearMePanelShell className="section-card" bodyClassName="section-card__body">
      <h2 className="section-title">Series Stop Dossier &amp; Tournament Readiness</h2>
      <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.65, color: '#cbd5e1' }}>
        <strong>{record.name}</strong>
        {stopCode ? ` (Smarter.Poker Verified Stop #${stopCode})` : ''}
        {tourLabel ? ` On The ${tourLabel} Circuit` : ''}
        {hostVenue ? ` Hosted At ${hostVenue}` : ''}
        {placeLabel ? ` In ${placeLabel}` : ''}
        {rangeLabel ? ` (${rangeLabel})` : ''}
        .{' '}
        {eventCount > 0
          ? `This Stop Tracks ${eventCount} Scheduled Tournament Flights And Trophy Events With Verified Structure Metadata And Live Alert Reminders.`
          : 'This Stop Record Remains Permanently Archived In The Smarter.Poker Live Tournament Series Ledger So Players Can Benchmark Historical Tour Stops, Host Cardroom Locations, And Upcoming Circuit Dates.'}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
        <Link href="/hub/poker-academy" className="back-link-btn">
          Free Tournament &amp; ICM Poker Academy
        </Link>
        <Link href="/hub/training/academy/phase-5/course-5-3" className="back-link-btn">
          Study MTT Push/Fold &amp; Bubble ICM Free
        </Link>
        <Link href="/tools/icm-calculator" className="back-link-btn">
          Free ICM Pay-Jump Calculator
        </Link>
        <Link href="/hub/poker-series" className="back-link-btn">
          Browse All Active Poker Series
        </Link>
        {record.stateDirectoryPath && (
          <Link href={record.stateDirectoryPath} className="back-link-btn">
            Explore {String(record.state || '').toUpperCase()} Live Poker Rooms
          </Link>
        )}
      </div>
    </PokerNearMePanelShell>
  );
}

function SeriesHead({ series, liveEvents = null }) {
  if (!isPublicSeries(series)) {
    return (
      <SEOHead
        title="Series Not Found"
        description="This poker tournament series is not available. Browse every tournament series and schedule on Smarter.Poker instead."
        noindex={true}
      />
    );
  }
  const geoRegion = series.state ? `US-${String(series.state).trim().toUpperCase()}` : null;
  const geoPlacename = [series.city, series.state].filter(Boolean).join(', ') || null;
  const scheduledEvents = Array.isArray(liveEvents) && liveEvents.length > 0
    ? liveEvents
    : (Array.isArray(series.events) ? series.events : []);
  const metaDescription = buildSeriesMetaDescription(series, scheduledEvents, { maxLength: 158 })
    || seriesDescription(series);

  if (Array.isArray(liveEvents) && liveEvents.length > 0 && (!Array.isArray(series.events) || series.events.length === 0)) {
    const nodes = seriesSchema(series);
    const subEvents = buildSeriesSubEventSchema(series, liveEvents);
    if (subEvents.length > 0 && Array.isArray(nodes)) {
      const eventNode = nodes.find((n) => n?.['@type'] === 'EventSeries' || n?.['@type'] === 'Event');
      if (eventNode) eventNode.subEvent = subEvents;
    }
    return (
      <SEOHead
        title={seriesTitle(series)}
        description={metaDescription}
        canonical={seriesPath(series)}
        ogImage={seriesOgImage(series) || series.logoUrl || null}
        jsonLd={nodes}
        geoRegion={geoRegion}
        geoPlacename={geoPlacename}
        markdownUrl={series?.id ? `https://smarter.poker/hub/series/${series.id}.md` : undefined}
      />
    );
  }

  return (
    <SEOHead
      title={seriesTitle(series)}
      description={metaDescription}
      canonical={seriesPath(series)}
      ogImage={seriesOgImage(series) || series.logoUrl || null}
      jsonLd={seriesSchema(series)}
      geoRegion={geoRegion}
      geoPlacename={geoPlacename}
      markdownUrl={series?.id ? `https://smarter.poker/hub/series/${series.id}.md` : undefined}
    />
  );
}

/**
 * What a reader gets before, or without, JavaScript. Googlebot renders JS,
 * but the crawlers that decide what ChatGPT, Claude and Perplexity can cite
 * largely do not, and before this they were served a spinner and 75 words of
 * chrome on all 246 series pages the sitemap offers. These are the facts the
 * server already has; the browser replaces this with the full schedule the
 * moment its own fetch resolves.
 */
function SeriesSummary({ series }) {
  if (!isPublicSeries(series)) return null;
  const place = seriesPlace(series);
  const range = formatRange(series.startDate, series.endDate);
  const money = (n) => `$${Number(n).toLocaleString('en-US')}`;
  const events = Array.isArray(series.events) ? series.events : [];
  const factKernel = buildSeriesFactKernel(series, place, range);
  const paaQuestions = buildSeriesPaaQuestions(series, place, range);
  // The parent row's figures, or the ones its events publish.
  const headline = seriesHeadlineFigures(series);
  const stateDirectoryPath = typeof series.stateDirectoryPath === 'string' ? series.stateDirectoryPath : null;
  return (
    <section className="series-summary" aria-label="Series Summary">
      <h1>{(typeof seriesHeading === 'function' ? seriesHeading(series) : '') || series.name}</h1>
      {factKernel && <p className="series-aeo-kernel">{factKernel}</p>}
      <SmarterScheduleAlertBar
        variant="series"
        label={(typeof seriesHeading === 'function' ? seriesHeading(series) : '') || series.name}
        redirectPath={`/hub/series/${encodeURIComponent(String(series.id || ''))}`}
      />
      <dl className="stats-grid-dl">
        {place && (
          <div>
            <dt>Where</dt>
            <dd>{place}</dd>
          </div>
        )}
        {range && (
          <div>
            <dt>When</dt>
            <dd>{range}</dd>
          </div>
        )}
        {headline.mainEventBuyin ? (
          <div>
            <dt>Main Event</dt>
            <dd>
              {money(headline.mainEventBuyin)} Buy-In
              {headline.mainEventGuaranteed ? ` With A ${money(headline.mainEventGuaranteed)} Guarantee` : ''}
            </dd>
          </div>
        ) : null}
        {series.totalEvents ? (
          <div>
            <dt>Events</dt>
            <dd>{series.totalEvents} Tournaments On The Schedule</dd>
          </div>
        ) : null}
      </dl>
      {/* THE SCHEDULE (AEO phase 3, 2026-09-19). Measured on production,
          every one of the 225 series pages served about 139 words and the
          sentence "Loading Series Details...", under a paragraph promising
          the full schedule below. The events were already in the API
          response this page awaits on the server; they were being dropped
          before the props were built. The paragraph below now promises the
          schedule only when the schedule is there. */}
      {events.length > 0 ? (
        <>
          <p>
            The Schedule For {series.name} Is Below, With Buy Ins And Start Times As The Venue
            Published Them. Browse Every Tournament Series On{' '}
            <a href="/hub/poker-series">Poker Series</a>, Or Find A Room Near You With{' '}
            <a href="/hub/poker-near-me/lobby">Poker Near Me</a>.
          </p>
          <h2 className="series-summary-schedule-heading">
            {events.length === 1 ? 'The Event' : `All ${events.length} Events`} At {series.name}
          </h2>
          <ol className="series-summary-schedule">
            {events.map((event, index) => (
              <li key={`${event.name}-${index}`}>
                <span className="sss-name">
                  {event.number ? `Event ${event.number}: ` : ''}{event.name}
                </span>
                <span className="sss-when">
                  {[formatEventDay(event.startDate), event.startTime ? `${event.startTime} Start` : null]
                    .filter(Boolean).join(' · ') || 'Date Not Announced'}
                </span>
                <span className="sss-terms">
                  {[
                    event.buyin ? `${money(event.buyin)} Buy In` : null,
                    event.guarantee ? `${money(event.guarantee)} Guaranteed` : null,
                    event.game,
                    event.flight,
                  ].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ol>
          {series.totalEvents > events.length && (
            <p className="series-summary-more">
              Showing {events.length} Of {series.totalEvents} Events. The Rest Load On The Full
              Schedule Below.
            </p>
          )}
        </>
      ) : (
        <p>
          The Schedule For {series.name} Has Not Been Published Yet. Buy Ins, Start Times And
          Results Are Added Here As The Venue Releases Them. Browse Every Tournament Series On{' '}
          <a href="/hub/poker-series">Poker Series</a>, Check Upcoming Stops On{' '}
          <a href="/hub/events-calendar">Poker Events Calendar</a>, Or Find A Room Near You With{' '}
          <a href="/hub/poker-near-me/lobby">Poker Near Me</a>
          {stateDirectoryPath ? (
            <>
              {' '}And Our <a href={stateDirectoryPath}>{series.state.toUpperCase()} Poker Rooms Directory</a>
            </>
          ) : null}
          .
        </p>
      )}
      {paaQuestions.length > 0 && (
        <section className="series-summary-faq" aria-label="Frequently Asked Questions">
          <h2>Frequently Asked Questions About {series.name}</h2>
          <dl>
            {paaQuestions.map((item) => (
              <div key={item.question}>
                <dt>{item.question}</dt>
                <dd>{item.answer}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </section>
  );
}

/** "Monday, April 20" - the year is already in the series date range above. */
function formatEventDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function SeriesDetailPage({ seoSeries = null }) {
  const hasMounted = useHasMounted();
  const router = useRouter();
  const { id } = router.query;
  const [menuOpen, setMenuOpen] = useState(false);
  const [scheduleNow, setScheduleNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setScheduleNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const [isFollowing, setIsFollowing] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [embedMessage, setEmbedMessage] = useState('');
  const [embedTheme, setEmbedTheme] = useState('dark');
  const [eventSearch, setEventSearch] = useState('');
  const [eventGameFilter, setEventGameFilter] = useState('all');
  const [eventBuyinFilter, setEventBuyinFilter] = useState('all');
  const [eventGtdOnly, setEventGtdOnly] = useState(false);
  const [expandedEvent, setExpandedEvent] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'event_number', direction: 'asc' });
  const [followPending, setFollowPending] = useState(false); // double-click guard
  const shareTimeoutRef = useRef(null); // for cleanup on unmount
  const embedTimeoutRef = useRef(null);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (shareTimeoutRef.current) clearTimeout(shareTimeoutRef.current);
      if (embedTimeoutRef.current) clearTimeout(embedTimeoutRef.current);
    };
  }, []);

  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // SWR — parallel fetch all series data
  // BUG FIX: use Promise.allSettled + per-request timeout so slow activity/results APIs
  // never block the critical series data from rendering (was Promise.all → all-or-nothing hang)
  const safeId = id ? encodeURIComponent(String(id)) : null;
  const swrKey = safeId ? `/api/poker/series?id=${safeId}` : null;
  const detailResponse = useSWR(swrKey, async () => {
    const fetchWithTimeout = (url, options = {}, ms = 8000) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      return fetch(url, { ...options, signal: controller.signal })
        .then(r => { clearTimeout(timer); return r; })
        .catch(e => { clearTimeout(timer); return { ok: false }; });
    };
    const fetchSeriesDetailWithTimeout = async (url, ms = 8000) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      try {
        const payload = await fetchPokerSeriesJson(url, { signal: controller.signal });
        clearTimeout(timer);
        return { ok: true, status: 200, json: async () => payload };
      } catch (err) {
        clearTimeout(timer);
        if (err && typeof err.status === 'number') {
          return { ok: false, status: err.status, json: async () => (err.payload || {}) };
        }
        return { ok: false };
      }
    };
    // BUG FIX: 8s per-request timeouts; secondary APIs (results/activity) degrade gracefully
    const results_arr = await Promise.allSettled([
      fetchSeriesDetailWithTimeout('/api/poker/series?id=' + safeId),
      fetchWithTimeout('/api/poker/results?series_id=' + safeId),
      fetchWithTimeout('/api/poker/follow?page_type=series&page_id=' + safeId),
      fetchWithTimeout('/api/poker/activity?page_type=series&page_id=' + safeId + '&limit=10'),
    ]);
    const [seriesRes, resultsRes, followRes, activityRes] = results_arr.map(r =>
      r.status === 'fulfilled' ? r.value : { ok: false }
    );
    if (!seriesRes || (seriesRes.ok === false && !seriesRes.status)) throw new Error('Network timeout');
    if (seriesRes.status === 410) throw new Error('Series removed (410 Gone)');
    if (seriesRes.status === 404) throw new Error('Series not found');
    if (!seriesRes.ok) throw new Error('API unavailable');
    const safeJson = async (r) => {
      if (!r || typeof r.json !== 'function') return {};
      try { return await r.json(); } catch { return {}; }
    };
    const [sj, rj, fj, aj] = await Promise.all([safeJson(seriesRes), safeJson(resultsRes), safeJson(followRes), safeJson(activityRes)]);
    const seriesObj = sj.success && sj.data ? (Array.isArray(sj.data) ? sj.data[0] : sj.data) : null;
    const payload = rj.success ? (rj.data || {}) : {};
    const res = payload.results && Array.isArray(payload.results) ? payload.results : (Array.isArray(payload) ? payload : []);
    const lb = payload.leaderboard && Array.isArray(payload.leaderboard) ? payload.leaderboard : (Array.isArray(rj.leaderboard) ? rj.leaderboard : []);
    const resultPayload = {
      series: seriesObj,
      results: res,
      leaderboard: lb,
      followerCount: fj.success ? (fj.follower_count || 0) : 0,
      activities: aj.success ? (Array.isArray(aj.activities || aj.data) ? (aj.activities || aj.data) : []) : []
    };
    if (seriesObj && safeId && typeof writePnmOfflineCache === 'function') {
      writePnmOfflineCache(`series:${safeId}`, resultPayload);
    }
    return resultPayload;
  }, {
    dedupingInterval: 15000,
    focusThrottleInterval: 30000,
    // Bug Fix: Don't Retry 404s Or 410s (Series Not Found / Gone): Stops Hammering The API
    onErrorRetry: (error, key, config, revalidate, { retryCount }) => {
      if (error.message && (error.message.includes('not found') || error.message.includes('410') || error.message.includes('removed'))) return;
      if (retryCount >= 3) return; // max 3 retries for actual network errors
      setTimeout(() => revalidate({ retryCount }), Math.min(1000 * 2 ** retryCount, 30000));
    },
  });
  const { data: swrData, isLoading: loading, error, mutate } = detailSnapshot(hasMounted, detailResponse);

  const [offlineSeriesFallback, setOfflineSeriesFallback] = useState(null);
  useEffect(() => {
    if (!safeId || swrData) {
      if (offlineSeriesFallback) setOfflineSeriesFallback(null);
      return;
    }
    if (error || (typeof isBrowserOffline === 'function' && isBrowserOffline())) {
      const cached = typeof readPnmOfflineCache === 'function'
        ? readPnmOfflineCache(`series:${safeId}`, { allowExpiredWhenOffline: true, allowExpired: Boolean(error) })
        : null;
      if (cached?.data) setOfflineSeriesFallback(cached);
    }
  }, [safeId, swrData, error]);

  // Bind realtime venue and series updates to cache invalidation
  // BUG FIX: Prevent global DDOS vector where ANY poker_series or poker_venue updated anywhere
  // in the DB caused EVERY connected user viewing ANY series to spam the /api/poker/series endpoint.
  // Now explicitly checks if the realtime payload aligns with our current ID, or if it's a reconnection.
  const venueRealtimeMountedRef = useRef(false);
  useVenueRealtime((payload) => {
    if (!payload) {
      if (!venueRealtimeMountedRef.current) {
        venueRealtimeMountedRef.current = true;
        return;
      }
      return mutate(); // Hard refresh on 5-min poll / visibility recovery
    }
    if (payload.table === 'poker_series' && payload.new && String(payload.new.id) === String(id)) {
      mutate();
    }
    // Note: changes to poker_venues or venue_daily_tournaments do not immediately mutate specific series detail caches unless they impact all venues, in which case a hard refresh is preferred or the DB trigger should touch poker_series.
  });

  const effectiveSwrData = swrData || offlineSeriesFallback?.data || null;
  const series = effectiveSwrData?.series || null;
  const results = effectiveSwrData?.results || [];
  const leaderboard = effectiveSwrData?.leaderboard || [];
  const followerCount = effectiveSwrData?.followerCount || 0;
  const activities = effectiveSwrData?.activities || [];

  // Load follow state from localStorage instantly and sync across tabs
  useEffect(() => {
    if (!router.isReady || !id) return;
    const updateFollowState = ({ revalidate = false } = {}) => {
      try {
        const followed = JSON.parse(localStorage.getItem('followed-series') || '[]');
        setIsFollowing(followed.includes(String(id)));
        // Revalidate SWR count only on actual follow/unfollow or cross-tab storage mutation, never unconditionally on initial mount
        if (revalidate && swrKey) mutate();
      } catch (e) { console.warn('[App] Handled exception:', e); }
    };
    updateFollowState({ revalidate: false });
    
    // BUG FIX: Full EventBus wiring + cross-tab localStorage event tracking for real-time reactivity
    const handleBusAction = (data) => {
      if (String(data.seriesId) === String(id)) {
        updateFollowState({ revalidate: true });
      }
    };
    
    // STORAGE-LISTENERS-NAME-THEIR-KEYS-1: a browser sends `storage` for every key
    // any other tab saves (a table or the messenger saves several times a
    // second). Only the followed list, or a cleared store, is about this page;
    // anything else used to re-ask /api/poker/series through mutate() each time.
    const onStorage = (event) => {
      if (event.key === null || event.key === 'followed-series') updateFollowState({ revalidate: true });
    };
    window.addEventListener('storage', onStorage);
    eventBus.on('series:favorite', handleBusAction);
    eventBus.on('series:unfavorite', handleBusAction);

    return () => {
      window.removeEventListener('storage', onStorage);
      eventBus.off('series:favorite', handleBusAction);
      eventBus.off('series:unfavorite', handleBusAction);
    };
  }, [id, router.isReady, swrKey, mutate]);

  const [itineraryIds, setItineraryIds] = useState([]);
  useEffect(() => {
    if (typeof window === 'undefined' || !id) return;
    try {
      const urlItinerary = new URLSearchParams(window.location.search).get('itinerary');
      if (urlItinerary) {
        const parsed = urlItinerary.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40);
        if (parsed.length > 0) {
          setItineraryIds(parsed);
          return;
        }
      }
      const stored = JSON.parse(window.localStorage.getItem(`sp_pnm_itinerary_v1:series:${id}`) || '[]');
      if (Array.isArray(stored)) setItineraryIds(stored.map(String));
    } catch { /* ignore */ }
  }, [id, router.asPath]);
  const toggleItineraryEvent = useCallback((evtId, e) => {
    e?.stopPropagation?.();
    const key = String(evtId);
    setItineraryIds((prev) => {
      const next = prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key];
      try {
        if (typeof window !== 'undefined' && id) {
          window.localStorage.setItem(`sp_pnm_itinerary_v1:series:${id}`, JSON.stringify(next));
        }
      } catch { /* ignore */ }
      return next;
    });
  }, [id]);
  const clearItinerary = useCallback(() => {
    setItineraryIds([]);
    try {
      if (typeof window !== 'undefined' && id) {
        window.localStorage.removeItem(`sp_pnm_itinerary_v1:series:${id}`);
        const url = new URL(window.location.href);
        if (url.searchParams.has('itinerary')) {
          url.searchParams.delete('itinerary');
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
      }
    } catch { /* ignore */ }
  }, [id]);

  const toggleFollow = useCallback(() => {
    if (followPending) return; // guard: block double-click
    const sid = String(id);
    const newState = !isFollowing;
    setIsFollowing(newState);
    setFollowPending(true);
    // Capture current count at call time for rollback integrity
    const countAtCall = swrData?.followerCount || 0;
    const newCount = newState ? countAtCall + 1 : Math.max(0, countAtCall - 1);
    
    if (swrData) {
      mutate({ ...swrData, followerCount: newCount }, false);
    }

    // Update localStorage for instant persistence
    try {
      const followed = JSON.parse(localStorage.getItem('followed-series') || '[]');
      let updated;
      if (newState) {
        updated = followed.includes(sid) ? followed : [...followed, sid];
      } else {
        updated = followed.filter(x => x !== sid);
      }
      localStorage.setItem('followed-series', JSON.stringify(updated));
      
      // Emit universal bus event for multi-tab synchronization within identical process memory
      try { 
        eventBus.emit(newState ? 'series:favorite' : 'series:unfavorite', { seriesId: sid, name: series?.name }, 'SeriesDetail'); 
      } catch (e) { console.warn('[App] Handled exception:', e); }
    } catch {
      // ignore
    }

    // Read canonical smarter-poker-auth token first, then fall back to sb-* keys
    let storedToken = null;
    try {
      storedToken = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token || null;
      if (!storedToken) {
        const tokenKey = Object.keys(localStorage || {}).find(k =>
          k.includes('auth-token') || k.includes('supabase.auth.token') || k.startsWith('sb-')
        );
        if (tokenKey) {
          storedToken = JSON.parse(localStorage.getItem(tokenKey) || '{}')?.access_token || null;
        }
      }
    } catch (e) { console.warn('[App] Handled exception:', e); }
    const token = typeof window !== 'undefined' && (window.__supabaseToken || storedToken);

    const rollbackFollow = (message) => {
      if (!isMountedRef.current) return;
      setIsFollowing(!newState);
      if (swrData) mutate({ ...swrData, followerCount: countAtCall }, false);
      try {
        const followed = JSON.parse(localStorage.getItem('followed-series') || '[]');
        const reverted = !newState
          ? (followed.includes(sid) ? followed : [...followed, sid])
          : followed.filter(x => x !== sid);
        localStorage.setItem('followed-series', JSON.stringify(reverted));
      } catch (e) { console.warn('[App] Handled exception:', e); }
      if (message) {
        setShareMessage(message);
        if (shareTimeoutRef.current) clearTimeout(shareTimeoutRef.current);
      }
    };

    if (token) {
      fetch('/api/poker/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({
          page_type: 'series',
          page_id: sid,
          action: newState ? 'follow' : 'unfollow',
        }),
      })
      .then(res => res.json())
      .then(data => {
        if (!data.success) throw new Error(data.error || 'Failed to update follow status');
      })
      .catch(e => {
        console.warn('[App] Handled promise rejection:', e?.message || e);
        rollbackFollow('Could Not Update Follow Status. Please Try Again.');
      })
      .finally(() => { if (isMountedRef.current) setFollowPending(false); });
    } else {
      if (isMountedRef.current) {
        setFollowPending(false);
        rollbackFollow('Sign In To Follow Series');
        shareTimeoutRef.current = setTimeout(() => { if (isMountedRef.current) setShareMessage(''); }, 3000);
      }
    }
  }, [followPending, id, isFollowing, swrData, mutate, series?.name]);

  function getAnonymousUserId() {
    try {
      let uid = localStorage.getItem('sp-anon-uid');
      if (!uid) {
        uid = 'anon-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem('sp-anon-uid', uid);
      }
      return uid;
    } catch {
      return 'anon-fallback';
    }
  }

  const handleDownloadIcs = () => {
    if (!series) return;
    const icsData = buildSeriesIcs(series);
    if (!icsData) return;
    const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${String(series.name || 'series').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-schedule.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
    if (isMountedRef.current) {
      setShareMessage('Calendar downloaded');
      if (shareTimeoutRef.current) clearTimeout(shareTimeoutRef.current);
      shareTimeoutRef.current = setTimeout(() => { if (isMountedRef.current) setShareMessage(''); }, 2500);
    }
  };

  const googleCalUrl = series ? buildGoogleCalendarUrl(series) : null;

  const handleEventRemindMe = (evt, eventObj) => {
    if (eventObj && typeof eventObj.stopPropagation === 'function') {
      eventObj.stopPropagation();
    }
    if (typeof window === 'undefined') return;
    const eventLabel = cleanEventName(evt?.event_name) || 'Tournament Event';
    const buyInLabel = evt?.buy_in != null ? formatMoney(evt.buy_in) : 'TBD';
    const dateLabel = evt?.start_date ? formatEventDate(evt.start_date) : 'Date TBD';
    const seriesLabel = series?.name ? decodeHtml(series.name) : 'This Poker Series';
    const redirectTarget = `/hub/series/${id || series?.id || ''}`;
    try {
      const seriesIdSlug = String(id || series?.id || 'series')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'series';
      const rawEventKey =
        evt?.event_number != null && String(evt.event_number).trim() !== ''
          ? String(evt.event_number)
          : eventLabel;
      const eventNumOrSlug = rawEventKey
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'event';
      const reminderEntry = {
        id: `series-reminder-${seriesIdSlug}-${eventNumOrSlug}`.slice(0, 80),
        kind: 'series-reminder',
        label: eventLabel.slice(0, 140),
        eventDate: evt?.start_date ? String(evt.start_date).slice(0, 40) : '',
        startDate: evt?.start_date ? String(evt.start_date).slice(0, 40) : '',
        seriesName: seriesLabel.slice(0, 140),
        venue: String(series?.venue_name || series?.venue || '').slice(0, 140),
        path: redirectTarget,
        toolSlug: 'series-event-reminder',
        toolName: 'Tournament Event Reminder',
        summaryText: `${eventLabel} (${buyInLabel} · ${dateLabel}) At ${seriesLabel}`.slice(0, 320),
        url: redirectTarget,
        savedAt: new Date().toISOString(),
      };
      const rawSaved = window.localStorage?.getItem('sp_saved_spots_v1');
      const parsedSaved = rawSaved ? JSON.parse(rawSaved) : [];
      const existingSaved = Array.isArray(parsedSaved) ? parsedSaved : [];
      const nextSaved = [
        reminderEntry,
        ...existingSaved.filter((item) => item && item.id !== reminderEntry.id),
      ].slice(0, 25);
      window.localStorage?.setItem('sp_saved_spots_v1', JSON.stringify(nextSaved));
    } catch (_) {
      /* ignore storage restrictions */
    }
    try {
      window.dispatchEvent(
        new CustomEvent('sp:seo-tool-engaged', {
          detail: {
            tool: 'series-event-reminder',
            eventName: eventLabel,
            buyIn: buyInLabel,
            date: dateLabel,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent('sp:open-quick-signup', {
          detail: {
            unlockKey: 'series-alerts-event-reminder',
            source: 'series-event-row-reminder',
            redirectPath: redirectTarget,
            eyebrow: 'Free Tournament Event Alert',
            title: `Remind Me: ${eventLabel}`,
            subtitle: `Get Free Start-Time & Registration Alerts For ${eventLabel} (${buyInLabel} Buy-In · ${dateLabel}) At ${seriesLabel}.`,
            benefits: [
              '100% Free Tournament Start-Time & Late-Reg Reminders',
              'Bookmark Series Schedules & Track Live Buy-Ins',
              'Sync Poker Bankroll Sessions & Venue Waitlists Free',
            ],
          },
        }),
      );
    } catch (_) {
      /* non-blocking */
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    const setMsg = (msg) => {
      if (!isMountedRef.current) return;
      setShareMessage(msg);
      // Clear previous timer before setting a new one
      if (shareTimeoutRef.current) clearTimeout(shareTimeoutRef.current);
      shareTimeoutRef.current = setTimeout(() => { if (isMountedRef.current) setShareMessage(''); }, 2500);
    };
    try {
      if (navigator.share) {
        await navigator.share({ title: series?.name || 'Tournament Series', url });
      } else {
        await navigator.clipboard.writeText(url);
        setMsg('Link copied!');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setMsg('Link copied!');
      } catch {
        setMsg('Could not copy link');
      }
    }
  };

  const handleCopyEmbed = () => {
    const embedId = String(series?.id || id || '').trim();
    if (!embedId || typeof window === 'undefined') return;
    const themeQs = embedTheme === 'light' ? '?theme=light' : '';
    const snippet = `<iframe src="https://smarter.poker/embed/series/${encodeURIComponent(embedId)}${themeQs}" width="100%" height="520" style="border:0;border-radius:12px;" loading="lazy"></iframe>`;
    const onCopied = () => {
      if (!isMountedRef.current) return;
      setEmbedMessage('Embed Code Copied');
      fetch('/api/poker/search-telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_type: 'embed_copied', surface: 'series_detail' }),
      }).catch(() => {});
      if (embedTimeoutRef.current) clearTimeout(embedTimeoutRef.current);
      embedTimeoutRef.current = setTimeout(() => { if (isMountedRef.current) setEmbedMessage(''); }, 2500);
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = snippet;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) onCopied();
      } catch { /* non-fatal */ }
    };
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(snippet).then(onCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  // Loading state (also show while router hasn't provided id yet)
  if (loading || !id || (error && isPublicSeries(seoSeries))) {
    return (
      <>
        <SeriesHead series={seoSeries} />
        <UniversalHeader 
          pageDepth={2} 
          onMenuClick={() => setMenuOpen(true)}
          onBackClick={() => {
          router.back();
        }}
        />
        <PokerNearMeFamilyNav />
        <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
        <SkipToMainLink />
      <main id="main-content" className="series-page" data-pnm-secondary-foundation="interaction-v1">
          <SeriesSummary series={seoSeries} />
          {/* The spinner is for the reader who is waiting. On the server
              nothing is waiting, and the summary above already carries the
              schedule, so saying it is still loading contradicts the page it
              sits in (AEO phase 3, 2026-09-19). */}
          {hasMounted && !error && (
            <div className="loading-container">
              <div className="loading-spinner" />
              <p className="loading-text">Loading Series Details...</p>
            </div>
          )}
          {hasMounted && error && (
            <p className="loading-text" role="status">
              Some Interactive Series Details Are Temporarily Unavailable. The Published Series Facts And Schedule Remain Available Above.
            </p>
          )}
          <SeriesStopDossierPanel
            record={seoSeries}
            eventCount={Array.isArray(seoSeries?.events) ? seoSeries.events.length : 0}
          />
      </main>
        <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: styles }} />
      </>
    );
  }

  // Error state
  if (error || !series) {
    return (
      <>
        <SeriesHead series={seoSeries} />
        <UniversalHeader 
          pageDepth={2} 
          onMenuClick={() => setMenuOpen(true)}
          onBackClick={() => {
          router.back();
        }}
        />
        <PokerNearMeFamilyNav />
        <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
        <SkipToMainLink />
      <main id="main-content" className="series-page" data-pnm-secondary-foundation="interaction-v1">
          <div className="error-container" style={{ textAlign: 'center', padding: '80px 20px' }}>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'center' }} aria-hidden="true">
              <PokerNearMeConsoleIcon name="info" className="series-glyph" />
            </div>
            <h2 className="error-title" style={{ fontSize: 24, color: '#fff', marginBottom: 8 }}>Series Not Found</h2>
            <p className="error-text" style={{ color: 'rgba(148,163,184,0.7)', marginBottom: 32, maxWidth: 400, margin: '0 auto 32px' }}>
              {(error && error.message) || 'This tournament series could not be found. It may have ended or been removed.'}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                onClick={() => router.push('/hub/poker-series')}
                style={{ padding: '12px 24px', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#ffffff', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}
              >
                Browse All Series
              </button>
              <button
                onClick={() => router.back()}
                style={{ padding: '12px 24px', background: 'rgba(255,255,255,0.08)', color: '#fff', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 0, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}
              >
                Go Back
              </button>
            </div>
          </div>
      </main>
        <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: styles }} />
      </>
    );
  }

  const tourStyle = TOUR_COLORS[series.short_name] || TOUR_COLORS[series.tour_code] || TOUR_COLORS.default;
  const typeStyle = SERIES_TYPE_COLORS[series.series_type] || SERIES_TYPE_COLORS.regional;
  const status = /^(cancelled|canceled)$/i.test(series.status || '')
    ? { label: 'Cancelled', color: '#94a3b8' }
    // Server and first client paint agree even across venue midnight. The
    // source schedule stays rendered; only the date-relative label waits.
    : scheduleDateStatus(series.start_date, series.end_date, hasMounted ? qualifiedScheduleZone(series, resolveVenueTimeZone) : null, scheduleNow);
  const location = getLocationParts(series);
  const venueName = series.venue_name || series.venue || '';
  // BUG FIX: compute once — was called 7x per render (3 callsites × color + 2 × category text)
  const detailVenueBadge = deriveDetailVenueBadge(series);
  const detailCategory = deriveDetailCategory(series);
  const detailCategoryColor = deriveDetailCategoryColor(series);
  // BUG FIX: sanitize source_url — block javascript:/data: XSS vectors before use in <a href>
  const rawSourceUrl = series.source_url || series.website || series.schedule_url || '';
  const sourceUrl = /^https?:\/\//i.test(rawSourceUrl) ? rawSourceUrl : '';
  
  // Clean rawEvents: filter out scraped garbage like ticker-text and slider_right
  const rawEvents = (series.events || []).filter(e => {
    const n = (e.event_name || '').toLowerCase();
    if (!n) return true;
    return !n.includes('ticker-text') && !n.includes('slider_right');
  });
  
  const sortEvents = (eventsToSort, config) => {
    return [...eventsToSort].sort((a, b) => {
      let valA = a[config.key];
      let valB = b[config.key];

      // Handle null/undefined values by pushing them to bottom
      if (valA === null || valA === undefined) return config.direction === 'asc' ? 1 : -1;
      if (valB === null || valB === undefined) return config.direction === 'asc' ? -1 : 1;

      // Type specific sorting
      if (config.key === 'start_date') {
        const msA = Date.parse(valA + 'T00:00:00');
        const msB = Date.parse(valB + 'T00:00:00');
        valA = isNaN(msA) ? 0 : msA;
        valB = isNaN(msB) ? 0 : msB;
      } else if (config.key === 'buy_in' || config.key === 'guarantee' || config.key === 'event_number') {
        valA = Number(valA) || 0;
        valB = Number(valB) || 0;
      }

      if (valA < valB) return config.direction === 'asc' ? -1 : 1;
      if (valA > valB) return config.direction === 'asc' ? 1 : -1;
      return 0;
    });
  };

  // Stamp stable itinerary keys BEFORE sorting/filtering so filtered/sorted rows
  // always toggle the exact same event in FestivalItineraryBuilder.
  const resolveItineraryKey = (evt, fallbackIdx) => (
    typeof getItineraryEventKey === 'function'
      ? getItineraryEventKey(evt, fallbackIdx)
      : String(evt?._itineraryKey ?? evt?.id ?? evt?.event_number ?? fallbackIdx)
  );
  const keyedRawEvents = rawEvents.map((e, origIdx) => ({
    ...e,
    _itineraryKey: resolveItineraryKey(e, origIdx),
  }));
  const events = sortConfig.key ? sortEvents(keyedRawEvents, sortConfig) : keyedRawEvents;
  const eventGames = Array.from(new Set(rawEvents.map(e => e.game_type ? formatGameType(e.game_type) : '').filter(Boolean))).sort();
  const filteredEvents = events.filter(evt => {
    if (eventSearch.trim()) {
      const q = eventSearch.toLowerCase().trim();
      const hay = `${cleanEventName(evt.event_name) || ''} ${evt.format || ''} ${evt.game_type || ''} ${evt.event_number || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (eventGameFilter !== 'all') {
      const gLabel = evt.game_type ? formatGameType(evt.game_type) : '';
      if (gLabel !== eventGameFilter) return false;
    }
    if (eventBuyinFilter !== 'all') {
      const b = Number(evt.buy_in || 0);
      if (eventBuyinFilter === 'under400' && !(b > 0 && b < 400)) return false;
      if (eventBuyinFilter === '400-1500' && !(b >= 400 && b <= 1500)) return false;
      if (eventBuyinFilter === '1500+' && !(b > 1500)) return false;
    }
    if (eventGtdOnly && !(Number(evt.guarantee || evt.guaranteed || 0) > 0)) return false;
    return true;
  });
  const venueHref = series.venue_slug ? '/hub/venues/' + series.venue_slug : (series.venue_id ? '/hub/venues/' + series.venue_id : null);
  const tourRouteCode = String(series.tour_code || series.short_name || '').trim().toUpperCase();
  const hasTourRoute = Boolean(tourRouteCode && TOUR_COLORS[tourRouteCode]);
  // Headline figures read the parent row first and its cleaned events second,
  // so a series whose row lacks a main event buy-in still states the one its
  // schedule publishes.
  const headlineSeries = { ...series, events: rawEvents };
  const headline = seriesHeadlineFigures(headlineSeries);

  return (
    <>
      <SeriesHead series={seoSeries || toSeoSeries(series)} />
      <UniversalHeader 
        pageDepth={2} 
        onMenuClick={() => setMenuOpen(true)}
        onBackClick={() => {
          router.back();
        }}
      />
      <PokerNearMeFamilyNav />
      <div className="smarterdesign pnm-sd-top">
        <PnmImageHeader route="series" title="Poker Series" heading="p" />
      </div>

      <HamburgerMenu
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
      />

      <SkipToMainLink />
      <main id="main-content" className="series-page" data-pnm-secondary-foundation="interaction-v1">


        {/* Breadcrumb Navigation */}
        <nav className="breadcrumb-nav" aria-label="Breadcrumb">
          <ol className="breadcrumb-list">
            <li className="breadcrumb-item">
              <Link href="/hub" legacyBehavior><a className="breadcrumb-link">Hub</a></Link>
              <span className="breadcrumb-sep">/</span>
            </li>
            <li className="breadcrumb-item">
              <Link href="/hub/poker-near-me/lobby" legacyBehavior><a className="breadcrumb-link">Poker Near Me</a></Link>
              <span className="breadcrumb-sep">/</span>
            </li>
            {series.tour && series.tour.toUpperCase() !== 'INDEPENDENT' && (
              <li className="breadcrumb-item">
                <Link href={'/hub/poker-series?tour=' + encodeURIComponent(series.tour)} legacyBehavior><a className="breadcrumb-link">{series.tour}</a></Link>
                <span className="breadcrumb-sep">/</span>
              </li>
            )}
            <li className="breadcrumb-item breadcrumb-current">
              {series.name}
            </li>
          </ol>
        </nav>

        {/* Header Section */}
        <PokerNearMePanelShell className="series-header" bodyClassName="series-header__body">

          {/* Square Venue Logo — top-left of header */}
          <PokerIdentityMark
            src={series.logo_url}
            name={series.name}
            size={72}
            className="series-identity-mark"
            priority
          />

          <div className="header-badges">
            {/* Tour Badge */}
            <span className="tour-badge">{detailVenueBadge}</span>

            {/* Series Type Badge */}
            <span className="type-badge">{detailCategory}</span>

            {/* Status Badge */}
            <span className="status-badge" data-tone={status.tone || 'neutral'}>{status.label}</span>
          </div>

          <h1 className="series-title">{decodeHtml((typeof seriesHeading === 'function' ? seriesHeading(series) : '') || series.name)}</h1>

          {/* Action Buttons */}
          <div className="action-buttons">
            <button
              className={'action-btn follow-btn' + (isFollowing ? ' following' : '')}
              onClick={toggleFollow}
            >
              {isFollowing ? (
                <>
                  <PokerNearMeConsoleIcon name="saved" className="action-btn__glyph" />
                  Following
                  {followerCount > 0 && <span className="follow-count">{followerCount}</span>}
                </>
              ) : (
                <>
                  <PokerNearMeConsoleIcon name="saved" className="action-btn__glyph" />
                  Follow
                  {followerCount > 0 && <span className="follow-count">{followerCount}</span>}
                </>
              )}
            </button>
            <button className="action-btn share-btn" onClick={handleShare}>
              <PokerNearMeConsoleIcon name="share" className="action-btn__glyph" />
              {shareMessage || 'Share'}
            </button>
            <button
              type="button"
              className="action-btn embed-btn"
              onClick={handleCopyEmbed}
              aria-live="polite"
            >
              {embedMessage || 'Copy Embed Widget'}
            </button>
            <button
              type="button"
              className="action-btn"
              onClick={() => setEmbedTheme(t => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle Embed Widget Theme"
              title="Switch Embed Widget Theme Between Dark And Light"
            >
              Embed: {embedTheme === 'light' ? 'Light' : 'Dark'}
            </button>
            <button
              className="action-btn calendar-btn"
              onClick={handleDownloadIcs}
              title="Add To Apple / Outlook Calendar (ICS)"
            >
              <PokerNearMeConsoleIcon name="calendar" className="action-btn__glyph" />
              Add To Calendar
            </button>
            {(series.id || id) && (
              <a
                href={`webcal://smarter.poker/api/poker/series-calendar?id=${encodeURIComponent(String(series.id || id))}&inline=1`}
                className="action-btn calendar-btn"
                title="Subscribe To Live Calendar Feed"
              >
                Subscribe Live
              </a>
            )}
            {googleCalUrl && (
              <a
                href={googleCalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="action-btn google-cal-btn"
                title="Add To Google Calendar"
              >
                Google Cal
              </a>
            )}
          </div>

          {/* AEO Fact Kernel */}
          <div className="series-aeo-kernel" style={{
            marginTop: '14px',
            padding: '12px 14px',
            background: 'rgba(0, 212, 255, 0.04)',
            border: '1px solid rgba(0, 212, 255, 0.15)',
            borderRadius: 0,
            fontSize: '13px',
            lineHeight: '1.5',
            color: '#cbd5e1'
          }}>
            <strong style={{ color: '#38bdf8', display: 'block', marginBottom: '4px', fontSize: '12px', letterSpacing: '0.5px' }}>
              Series Overview
            </strong>
            <p style={{ margin: 0 }}>{buildSeriesFactKernel(headlineSeries, venueName, formatDateRange(series.start_date, series.end_date))}</p>
          </div>
        </PokerNearMePanelShell>

        <SmarterScheduleAlertBar
          variant="series"
          label={decodeHtml((typeof seriesHeading === 'function' ? seriesHeading(series) : '') || series.name)}
          redirectPath={`/hub/series/${encodeURIComponent(String(series.id || id || ''))}`}
        />

        {/* Key Stats Grid */}
        <PokerNearMePanelShell className="stats-grid" bodyClassName="stats-grid__body" aria-label="Tournament Series Quick Facts">
          <dl className="stats-grid-dl" style={{ display: 'contents' }}>
            <div className="stat-card">
              <dt className="stat-label">Dates</dt>
              <dd className="stat-value">{formatDateRange(series.start_date, series.end_date)}</dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">Main Event Buy-In</dt>
              <dd className="stat-value">{headline.mainEventBuyin ? formatMoney(headline.mainEventBuyin) : 'Not Announced'}</dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">Total Events</dt>
              <dd className="stat-value">{events.length || series.total_events || 'TBD'}</dd>
            </div>
            {(() => {
              const buyIns = events.filter(e => e.buy_in).map(e => Number(e.buy_in));
              const minBuy = buyIns.length ? Math.min(...buyIns) : null;
              const maxBuy = buyIns.length ? Math.max(...buyIns) : null;
              return minBuy ? (
                <div className="stat-card">
                  <dt className="stat-label">Buy-In Range</dt>
                  <dd className="stat-value">{formatMoney(minBuy)} - {formatMoney(maxBuy)}</dd>
                </div>
              ) : null;
            })()}
            {(() => {
              // Flights of one event share one guarantee; the naive sum
              // counted Day 1A and Day 1B's $300K twice.
              const seriesGtd = Number(series.total_guaranteed) > 0 ? Number(series.total_guaranteed) : headline.eventGuaranteed;
              return seriesGtd ? (
                <div className="stat-card">
                  <dt className="stat-label">Total Guaranteed</dt>
                  <dd className="stat-value">{formatMoney(seriesGtd)}</dd>
                </div>
              ) : null;
            })()}
            {headline.mainEventGuaranteed ? (
              <div className="stat-card">
                <dt className="stat-label">Main Event GTD</dt>
                <dd className="stat-value">{formatMoney(headline.mainEventGuaranteed)}</dd>
              </div>
            ) : null}
            <div className="stat-card">
              <dt className="stat-label">Series Type</dt>
              <dd className="stat-value">
                <span className="inline-type-dot" style={{ background: detailCategoryColor }} />
                {detailCategory}
              </dd>
            </div>
          </dl>
        </PokerNearMePanelShell>

        <div style={{ margin: '18px 0', display: 'grid', gap: 18 }}>
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={`series-${String(id || 'detail')}`}
            title={`Track ${series?.name || 'This Poker Series'} Events, Buy-Ins & Alerts Free`}
            redirectPath={`/hub/series/${id || ''}`}
          />
          <SmarterConversionCta
            eyebrow="Free Tournament Series Companion"
            title="Save This Series Schedule & Track Live Buy-Ins Free"
            description="Create A Free Smarter.Poker Account To Bookmark Events, Sync Tournament Schedules, And Track Your Live Poker Bankroll."
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=${encodeURIComponent(`/hub/series/${id || ''}`)}&src=series`}
            secondaryLabel="Sign In"
            secondaryHref={`/auth/login?redirect=${encodeURIComponent(`/hub/series/${id || ''}`)}`}
            highlights={['Free Account', 'Schedule Alerts', 'Bankroll Tracker']}
          />
        </div>

        {/* Conversational People Also Ask (AEO FAQ Section) */}
        {series && (
          <PokerNearMePanelShell className="section-card series-paa-section" bodyClassName="section-card__body" aria-label="Frequently Asked Questions">
            <h2 className="section-title">Frequently Asked Questions</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
              {buildSeriesPaaQuestions(headlineSeries, venueName, formatDateRange(series.start_date, series.end_date)).map((item, qIdx) => (
                <details key={qIdx} style={{
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: 0,
                  padding: '12px 14px',
                  color: '#e2e8f0'
                }}>
                  <summary style={{
                    fontWeight: '600',
                    fontSize: '14px',
                    cursor: 'pointer',
                    color: '#00D4FF',
                    outline: 'none'
                  }}>
                    {item.question}
                  </summary>
                  <p style={{ margin: '8px 0 0', fontSize: '13px', lineHeight: '1.5', color: '#94a3b8' }}>
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </PokerNearMePanelShell>
        )}

        {/* Venue Info */}
        <PokerNearMePanelShell className="section-card" bodyClassName="section-card__body">
          <h2 className="section-title">Venue Information</h2>
          <dl className="venue-info">
            {venueName && (
              <div className="venue-row">
                <dt className="venue-label">Venue</dt>
                {venueHref ? (
                  <dd className="venue-value">
                    <Link href={venueHref} legacyBehavior>
                      <a className="venue-value-link">{venueName}</a>
                    </Link>
                  </dd>
                ) : (
                  <dd className="venue-value">{venueName}</dd>
                )}
              </div>
            )}
            {(location.city || location.state) && (
              <div className="venue-row">
                <dt className="venue-label">Location</dt>
                <dd className="venue-value">
                  {location.city}{location.city && location.state ? ', ' : ''}{location.state}
                </dd>
              </div>
            )}
            <div className="venue-links">
              {venueHref && (
                <Link href={venueHref} legacyBehavior>
                  <a className="venue-link venue-link-primary">
                    <PokerNearMeConsoleIcon name="location" className="series-glyph" />
                    View Venue Page
                  </a>
                </Link>
              )}
              {hasTourRoute && (
                <Link href={`/hub/tours/${encodeURIComponent(tourRouteCode)}`} legacyBehavior>
                  <a className="venue-link">
                    <PokerNearMeConsoleIcon name="trophy" className="series-glyph" />
                    {tourRouteCode} Tour Schedule
                  </a>
                </Link>
              )}
              {seoSeries?.stateDirectoryPath && (
                <Link href={seoSeries.stateDirectoryPath} legacyBehavior>
                  <a className="venue-link">
                    <PokerNearMeConsoleIcon name="location" className="series-glyph" />
                    {String(series.state || location.state || '').toUpperCase()} Poker Rooms
                  </a>
                </Link>
              )}
              {(venueName || location.city) && (
                <Link
                  href={'/hub/poker-near-me/lobby?q=' + encodeURIComponent(venueName || location.city)}
                  legacyBehavior
                >
                  <a className="venue-link">
                    <PokerNearMeConsoleIcon name="globe" className="series-glyph" />
                    Find On Poker Near Me
                  </a>
                </Link>
              )}
              {sourceUrl && (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="venue-link external"
                >
                  <PokerNearMeConsoleIcon name="globe" className="series-glyph" />
                  Official Website
                </a>
              )}
            </div>
          </dl>
        </PokerNearMePanelShell>

        {/* Events Section */}
        {!swrData && offlineSeriesFallback && typeof VenueOfflineBanner === 'function' && (
          <VenueOfflineBanner
            cachedAt={offlineSeriesFallback.cachedAt}
            isExpired={offlineSeriesFallback.isExpired}
            entityLabel="Series Schedule"
            onRetry={() => mutate()}
          />
        )}
        <PokerNearMePanelShell className="section-card" bodyClassName="section-card__body">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '12px' }}>
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              Event Schedule
              {events.length > 0 && <span className="event-count">{events.length + ' events'}</span>}
            </h2>
            {events.length > 0 && typeof PrintScheduleButton === 'function' && (
              <PrintScheduleButton label="Print Schedule" />
            )}
          </div>

          {typeof FestivalBudgetEstimator === 'function' && (
            <FestivalBudgetEstimator
              currency={safeSeriesCurrency(series)}
              events={events}
              metadata={{
                mainEventBuyin: series.main_event_buyin,
                buyInRange: series.buy_in_range,
                totalGuaranteed: series.total_guaranteed || series.guaranteed_pool,
                eventCount: series.total_events || series.event_count,
              }}
              title={series.name || 'Poker Series'}
            />
          )}

          {events.length > 0 ? (
            <>
            {typeof FestivalItineraryBuilder === 'function' && (
              <FestivalItineraryBuilder
                title={series.name || 'Poker Series'}
                events={events}
                selectedIds={itineraryIds}
                seriesId={series.id || id}
                currency={safeSeriesCurrency(series)}
                onClear={clearItinerary}
              />
            )}
            {events.length > 3 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', margin: '12px 0 14px' }}>
                <input
                  type="search"
                  aria-label="Search Series Events"
                  placeholder="Search Events..."
                  value={eventSearch}
                  onChange={e => setEventSearch(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => { if (e.key === 'Escape' && (eventSearch)) { e.preventDefault(); e.stopPropagation(); setEventSearch(''); } }}
                  style={{ flex: '1 1 200px', minHeight: 40, padding: '8px 12px', background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(148,163,184,0.28)', color: '#f8fafc', fontSize: 16 }}
                />
                {eventGames.length > 1 && (
                  <select
                    aria-label="Filter Series Events By Game"
                    value={eventGameFilter}
                    onChange={e => setEventGameFilter(e.target.value)}
                    style={{ minHeight: 40, padding: '8px 10px', background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(148,163,184,0.28)', color: '#f8fafc', fontSize: 13 }}
                  >
                    <option value="all">All Games</option>
                    {eventGames.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                )}
                <select
                  aria-label="Filter Series Events By Buy-In"
                  value={eventBuyinFilter}
                  onChange={e => setEventBuyinFilter(e.target.value)}
                  style={{ minHeight: 40, padding: '8px 10px', background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(148,163,184,0.28)', color: '#f8fafc', fontSize: 13 }}
                >
                  <option value="all">All Buy-Ins</option>
                  <option value="under400">Under $400</option>
                  <option value="400-1500">$400 - $1,500</option>
                  <option value="1500+">$1,500+</option>
                </select>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#cbd5e1', cursor: 'pointer', minHeight: 40 }}>
                  <input type="checkbox" checked={eventGtdOnly} onChange={e => setEventGtdOnly(e.target.checked)} />
                  <span>Guaranteed Only</span>
                </label>
                {(eventSearch || eventGameFilter !== 'all' || eventBuyinFilter !== 'all' || eventGtdOnly) && (
                  <button
                    type="button"
                    className="action-btn"
                    onClick={() => { setEventSearch(''); setEventGameFilter('all'); setEventBuyinFilter('all'); setEventGtdOnly(false); }}
                  >
                    Reset ({filteredEvents.length}/{events.length})
                  </button>
                )}
              </div>
            )}
            <div className="events-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="events-table" aria-label="Official Tournament Event Schedule">
                <caption className="sr-only">
                  Official Tournament Event Schedule For {series.name || 'Poker Series'}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" onClick={() => handleSort('event_number')} style={{ cursor: 'pointer' }}># {sortConfig.key === 'event_number' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                    <th scope="col">Event</th>
                    <th scope="col" onClick={() => handleSort('start_date')} style={{ cursor: 'pointer' }}>Date {sortConfig.key === 'start_date' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                    <th scope="col" onClick={() => handleSort('buy_in')} style={{ cursor: 'pointer' }}>Buy-In {sortConfig.key === 'buy_in' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                    <th scope="col" onClick={() => handleSort('guarantee')} style={{ cursor: 'pointer' }}>GTD {sortConfig.key === 'guarantee' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                    <th scope="col">Game</th>
                    <th scope="col">Stack</th>
                    <th scope="col">Format</th>
                    <th scope="col">Alert</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEvents.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: '24px 16px', textAlign: 'center', color: '#cbd5e1', fontSize: '14px' }}>
                        <div>No Events Match Your Current Filters.</div>
                        <button
                          type="button"
                          className="action-btn"
                          style={{ marginTop: '10px' }}
                          onClick={() => { setEventSearch(''); setEventGameFilter('all'); setEventBuyinFilter('all'); setEventGtdOnly(false); }}
                        >
                          Reset Event Filters
                        </button>
                      </td>
                    </tr>
                  ) : filteredEvents.map((evt, i) => {
                    const rowCurrency = safeSeriesCurrency(evt) !== 'USD' ? safeSeriesCurrency(evt) : safeSeriesCurrency(series);
                    const stableItineraryKey = resolveItineraryKey(evt, i);
                    // BUG FIX: Use composite key including strict array index to absolutely prevent 
                    // React Fragment key collisions when two events share the same event_number and name.
                    const evtBaseKey = (evt.event_number != null && evt.event_number !== '') ? evt.event_number : i + 1;
                    const evtKey = `${evtBaseKey}-${(evt.event_name || '').slice(0, 20) || i}-${i}`;
                    var isExpanded = expandedEvent === evtKey;
                    const rowEventLabel = cleanEventName(evt.event_name) || 'TBD';
                    return (
                      <Fragment key={'evt-' + evtKey}>
                        <tr
                          className={'event-row-clickable' + (isExpanded ? ' expanded' : '')}
                          onClick={function () { setExpandedEvent(isExpanded ? null : evtKey); }}
                        >
                          <td className="event-num">{evt.event_number != null && evt.event_number !== '' ? evt.event_number : i + 1}</td>
                          <td className="event-name">
                            {rowEventLabel}
                            <span className="expand-indicator">{isExpanded ? '\u25B2' : '\u25BC'}</span>
                            {typeof TournamentValueBadges === 'function' && (
                              <div style={{ marginTop: '4px' }}>
                                <TournamentValueBadges tournament={evt} max={2} />
                              </div>
                            )}
                          </td>
                          <td className="event-date">
                            <span className="event-date-main">{formatEventDate(evt.start_date)}</span>
                            {(evt.start_time || extractTimeFromName(evt.event_name)) && (
                              <span className="event-time-sub">{format12HourTime(evt.start_time) || extractTimeFromName(evt.event_name)}</span>
                            )}
                          </td>
                          <td className="event-buyin">{evt.buy_in ? formatMoney(evt.buy_in, rowCurrency) : 'TBD'}</td>
                          <td className="event-gtd">{(evt.guarantee || evt.guaranteed) ? formatMoney(evt.guarantee || evt.guaranteed, rowCurrency) : '--'}</td>
                          <td className="event-game">{evt.game_type ? formatGameType(evt.game_type) : '--'}</td>
                          <td className="event-stack">{evt.starting_stack ? Number(evt.starting_stack).toLocaleString() : '--'}</td>
                          <td className="event-format">{evt.format || '--'}</td>
                          <td className="event-remind">
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="event-remind-btn"
                                data-testid={`series-event-plan-btn-${i}`}
                                aria-pressed={itineraryIds.includes(stableItineraryKey)}
                                onClick={(eventObj) => toggleItineraryEvent(stableItineraryKey, eventObj)}
                              >
                                {itineraryIds.includes(stableItineraryKey) ? 'In Plan' : '+ Plan'}
                              </button>
                              <button
                                type="button"
                                className="event-remind-btn"
                                data-testid={`series-event-remind-btn-${i}`}
                                aria-label={`Set Free Reminder For ${rowEventLabel}`}
                                onClick={(eventObj) => handleEventRemindMe(evt, eventObj)}
                              >
                                Remind Me
                              </button>
                              <Link
                                href={`/hub/bankroll-manager?view=log-session&category=tournament&venue_id=${encodeURIComponent(series?.venue_id || '')}&venue_name=${encodeURIComponent(series?.venue_name || series?.name || '')}&buy_in=${encodeURIComponent(evt.buy_in || '')}&description=${encodeURIComponent(rowEventLabel || '')}`}
                                className="event-remind-btn"
                                data-testid={`series-event-log-btn-${i}`}
                                onClick={(eventObj) => eventObj.stopPropagation()}
                                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
                              >
                                Log Event
                              </Link>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="event-detail-row">
                            <td colSpan="9">
                              <div className="event-detail-content">
                                <div className="event-detail-grid">
                                  {evt.event_name && (
                                    <div className="detail-field">
                                      <span className="detail-label">Event</span>
                                      <span className="detail-value">{evt.event_name}</span>
                                    </div>
                                  )}
                                  {evt.start_date && (
                                    <div className="detail-field">
                                      <span className="detail-label">Date</span>
                                      <span className="detail-value">{formatEventDate(evt.start_date)}{evt.end_date && evt.end_date !== evt.start_date ? ' - ' + formatEventDate(evt.end_date) : ''}</span>
                                    </div>
                                  )}
                                  {evt.buy_in && (
                                    <div className="detail-field">
                                      <span className="detail-label">Buy-In</span>
                                      <span className="detail-value detail-highlight">{formatMoney(evt.buy_in, rowCurrency)}</span>
                                    </div>
                                  )}
                                  {evt.fee && (
                                    <div className="detail-field">
                                      <span className="detail-label">Fee</span>
                                      <span className="detail-value">{formatMoney(evt.fee, rowCurrency)}</span>
                                    </div>
                                  )}
                                  {(evt.guarantee || evt.guaranteed) && (
                                    <div className="detail-field">
                                      <span className="detail-label">Guaranteed</span>
                                      <span className="detail-value detail-highlight">{formatMoney(evt.guarantee || evt.guaranteed, rowCurrency)}</span>
                                    </div>
                                  )}
                                  {evt.game_type && (
                                    <div className="detail-field">
                                      <span className="detail-label">Game</span>
                                      <span className="detail-value">{formatGameType(evt.game_type)}</span>
                                    </div>
                                  )}
                                  {evt.format && (
                                    <div className="detail-field">
                                      <span className="detail-label">Format</span>
                                      <span className="detail-value">{evt.format}</span>
                                    </div>
                                  )}
                                  {evt.start_time && (
                                    <div className="detail-field">
                                      <span className="detail-label">Start Time</span>
                                      <span className="detail-value">{format12HourTime(evt.start_time)}</span>
                                    </div>
                                  )}
                                  {evt.reg_open_until && (
                                    <div className="detail-field">
                                      <span className="detail-label">Registration Open Until</span>
                                      <span className="detail-value">{evt.reg_open_until}</span>
                                    </div>
                                  )}
                                  {(evt.starting_stack || evt.starting_chips) && (
                                    <div className="detail-field">
                                      <span className="detail-label">Starting Chips</span>
                                      <span className="detail-value">{typeof (evt.starting_stack || evt.starting_chips) === 'number' ? (evt.starting_stack || evt.starting_chips).toLocaleString() : (evt.starting_stack || evt.starting_chips)}</span>
                                    </div>
                                  )}
                                  {(evt.levels || evt.blind_levels || evt.level_duration_minutes) && (
                                    <div className="detail-field">
                                      <span className="detail-label">Blind Levels</span>
                                      <span className="detail-value">
                                        {evt.levels || evt.blind_levels
                                          ? `${evt.levels || evt.blind_levels}${evt.level_duration_minutes ? ` (${evt.level_duration_minutes} min each)` : ''}`
                                          : `${evt.level_duration_minutes} min levels`}
                                      </span>
                                    </div>
                                  )}
                                  {(evt.late_reg_levels || evt.late_reg || evt.late_registration) && (
                                    <div className="detail-field">
                                      <span className="detail-label">Late Registration</span>
                                      <span className="detail-value detail-late-reg">{evt.late_reg_levels || evt.late_reg || evt.late_registration}</span>
                                    </div>
                                  )}
                                  {evt.notes && (
                                    <div className="detail-field full-width">
                                      <span className="detail-label">Notes</span>
                                      <span className="detail-value">{evt.notes}</span>
                                    </div>
                                  )}
                                  <div className="detail-field full-width" style={{ marginTop: 8 }}>
                                    <button
                                      type="button"
                                      data-testid="series-event-export-ics"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const ics = buildSingleEventIcs(evt, series);
                                        if (!ics) return;
                                        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                                        const url = URL.createObjectURL(blob);
                                        const a = document.createElement('a');
                                        a.href = url;
                                        a.download = `event-${evt.event_number || evt.id || 'schedule'}.ics`;
                                        document.body.appendChild(a);
                                        a.click();
                                        document.body.removeChild(a);
                                        URL.revokeObjectURL(url);
                                      }}
                                      style={{
                                        minHeight: 38,
                                        padding: '6px 12px',
                                        borderRadius: 6,
                                        border: '1px solid rgba(56, 189, 248, 0.45)',
                                        background: 'rgba(14, 165, 233, 0.14)',
                                        color: '#e0f2fe',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Add Event To Calendar
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <div className="no-events">
              <PokerNearMeConsoleIcon name="calendar" className="series-glyph" />
              <p>Event Schedule Not Yet Available</p>
              <p className="no-events-sub">Check Back Closer To The Series Start Date For The Full Schedule.</p>
            </div>
          )}
        </PokerNearMePanelShell>

        {/* Results & Leaderboard Section */}
        <PokerNearMePanelShell className="section-card" bodyClassName="section-card__body">
          <h2 className="section-title">Results &amp; Leaderboard</h2>

          {results.length === 0 && leaderboard.length === 0 && (
            <div className="no-events">
              <PokerNearMeConsoleIcon name="trophy" className="series-glyph" />
              <p>Results Will Be Posted As Events Complete.</p>
            </div>
          )}

          {/* Leaderboard Sub-section */}
          {leaderboard.length > 0 && (
            <div className="leaderboard-section">
              <h3 className="subsection-title">Leaderboard</h3>
              <div className="leaderboard-table-wrap" style={{ overflowX: 'auto' }}>
                <table className="leaderboard-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Player</th>
                      <th>Earnings</th>
                      <th>Cashes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((entry, idx) => {
                      const rank = entry.rank || idx + 1;
                      const podiumColor = PODIUM_COLORS[rank] || null;
                      return (
                        <tr key={idx} className={rank <= 3 ? 'podium-row' : ''}>
                          <td className="lb-rank" style={podiumColor ? { color: podiumColor } : {}}>
                            {rank <= 3 ? (
                              <span className="rank-medal" style={{ background: podiumColor }}>{rank}</span>
                            ) : rank}
                          </td>
                          <td className="lb-player" style={podiumColor ? { color: podiumColor } : {}}>
                            {entry.name}
                          </td>
                          <td className="lb-earnings">{formatMoney(entry.totalEarnings)}</td>
                          <td className="lb-cashes">{entry.cashes}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Individual Results Sub-section */}
          {results.length > 0 && (
            <div className="individual-results-section">
              <h3 className="subsection-title">Individual Results</h3>
              <div className="ind-results-grid">
                {results.map((result, idx) => (
                  <div key={idx} className="ind-result-card">
                    <div className="ind-result-name">{result.event_name}</div>
                    <div className="ind-result-details">
                      {result.winner_name && (
                        <div className="ind-result-row">
                          <span className="ind-result-label">Winner</span>
                          <span className="ind-result-winner">{result.winner_name}</span>
                        </div>
                      )}
                      {result.winner_prize && (
                        <div className="ind-result-row">
                          <span className="ind-result-label">Prize</span>
                          <span className="ind-result-prize">{formatMoney(result.winner_prize)}</span>
                        </div>
                      )}
                      {result.total_entries && (
                        <div className="ind-result-row">
                          <span className="ind-result-label">Entries</span>
                          <span className="ind-result-value">{result.total_entries}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </PokerNearMePanelShell>

        {/* Activity Feed Section */}
        <PokerNearMePanelShell className="section-card" bodyClassName="section-card__body">
          <h2 className="section-title">Updates</h2>

          {activities.length === 0 && (
            <div className="no-events">
              <PokerNearMeConsoleIcon name="info" className="series-glyph" />
              <p>No Updates Yet.</p>
            </div>
          )}

          {activities.length > 0 && (
            <div className="activity-list">
              {activities.map((activity, idx) => {
                const typeColor = ACTIVITY_TYPE_COLORS[activity.activity_type] || ACTIVITY_TYPE_COLORS.update;
                return (
                  <div key={activity.id || idx} className="activity-item">
                    <div className="activity-header">
                      <span
                        className="activity-type-badge"
                        style={{
                          background: typeColor.bg,
                          color: typeColor.text,
                          borderColor: typeColor.border,
                        }}
                      >
                        {(activity.activity_type || 'update').charAt(0).toUpperCase() + (activity.activity_type || 'update').slice(1)}
                      </span>
                      <span className="activity-time">{timeAgo(activity.created_at)}</span>
                    </div>
                    <p className="activity-content">{activity.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </PokerNearMePanelShell>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          {(() => {
            const activeRecord = series || seoSeries || {};
            const locParts = getLocationParts(activeRecord) || {};
            return (
              <SeriesOrganizerCrewBridge
                seriesSlug={String(activeRecord.slug || activeRecord.id || id || '')}
                seriesName={String(activeRecord.name || activeRecord.series_name || '')}
                city={String(locParts.city || activeRecord.city || '')}
                state={String(locParts.state || activeRecord.state || '')}
                surface="hub_series_detail"
              />
            );
          })()}
        </div>
        <SeriesStopDossierPanel
          record={series || seoSeries}
          eventCount={events.length}
        />
      </main>

      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: styles }} />
    </>
  );
}

const styles = `
  /* Metal UI Variables */
  :root {
    --metal-dark: #0a0a15;
    --metal-base: #0d1117;
    --metal-mid: #1a2332;
    --metal-highlight: #3d4f5f;
    --neon-cyan: #00D4FF;
    --neon-cyan-glow: rgba(0, 212, 255, 0.6);
    --metal-gradient: linear-gradient(180deg, #3d4f5f 0%, #1a2332 50%, #0d1117 100%);
    --glow-cyan: 0 0 10px var(--neon-cyan), 0 0 20px var(--neon-cyan-glow);
  }

  .series-page {
    min-height: 100vh; padding-bottom: 70px;
    background: radial-gradient(ellipse at 20% 50%, rgba(59, 130, 246, 0.08) 0%, transparent 50%),
                radial-gradient(ellipse at 80% 20%, rgba(0, 212, 255, 0.06) 0%, transparent 50%),
                linear-gradient(180deg, #030712 0%, #0f172a 100%);
    padding: 20px 16px 60px;
    font-family: 'Rajdhani', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    color: #e2e8f0;
  }

  /* Breadcrumb Navigation */
  .breadcrumb-nav {
    max-width: 900px;
    margin: 0 auto 20px;
  }
  .breadcrumb-list {
    display: flex;
    align-items: center;
    list-style: none;
    margin: 0;
    padding: 0;
    flex-wrap: wrap;
    gap: 0;
  }
  .breadcrumb-item {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 13px;
    font-weight: 500;
  }
  .breadcrumb-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: #94a3b8;
    text-decoration: none;
    transition: color 0.2s;
  }
  .breadcrumb-link:hover {
    color: #00D4FF;
  }
  .breadcrumb-sep {
    display: inline-flex;
    align-items: center;
    margin: 0 8px;
    color: #9fbacc;
  }
  .breadcrumb-current {
    color: #00D4FF;
    font-weight: 600;
    max-width: 280px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Header */
  body.world-poker-near-me .pnc-panel.series-header {
    width: min(100%, 900px);
    max-width: 900px;
    margin: 0 auto 28px;
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    background-color: transparent !important;
    background-image: none !important;
    backdrop-filter: none !important;
    box-shadow: none !important;
    overflow: visible !important;
    transform: none !important;
  }
  .series-header__body {
    padding-top: 6px;
    padding-bottom: 20px;
  }

  .header-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-bottom: 16px;
  }

  /* The three badges were a gradient chip, a tinted pill and an outlined
     pill, each coloured from its own table. They are labels; they print as
     labels in the console's own inks, separated by an engraved rule. */
  body.world-poker-near-me .series-header .tour-badge {
    display: inline-flex;
    align-items: center;
    padding: 0 14px 0 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    color: #45adff !important;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.16em;
    text-shadow: 0 0 6px rgba(49,168,255,0.55), 0 1px 2px rgba(0,0,0,0.85);
  }

  body.world-poker-near-me .series-header .type-badge,
  body.world-poker-near-me .series-header .status-badge {
    display: inline-flex;
    align-items: center;
    padding: 0 14px !important;
    border: 0 !important;
    border-left: 1px solid #000 !important;
    border-radius: 0 !important;
    background: none !important;
    box-shadow: inset 1px 0 0 rgba(255,255,255,0.08) !important;
    color: #9aa5b3 !important;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
  }


  .series-title {
    font-size: 28px;
    font-weight: 800;
    color: #f1f5f9;
    margin: 0 0 20px;
    line-height: 1.25;
    letter-spacing: -0.02em;
  }

  /* Action Buttons */
  .action-buttons {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
  }

  /* The action plates are painted. Nothing here draws a button, and a
     phone cannot hover, so the lift states below are gone. */
  body.world-poker-near-me .series-header .action-btn {
    display: inline-flex;
    min-width: 150px;
    min-height: 48px;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 0 20px !important;
    color: #e4e7ec !important;
    cursor: pointer;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.1em;
    text-shadow: 0 1px 0 #050607, 0 2px 4px rgba(0,0,0,0.85);
    border: 3px solid transparent !important;
    border-image: url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch !important;
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    color: #f2f7ff !important;
  }
  body.world-poker-near-me .series-header .action-btn.follow-btn {
    color: #f4f7fb !important;
    text-shadow: 0 0 8px rgba(140,210,255,0.85), 0 2px 4px rgba(0,0,0,0.7);
    border: 3px solid transparent !important;
    border-image: url('/images/smarterdesign/chrome-active-v2.webp') 11 / 4px stretch !important;
    background: linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    color: #ffffff !important;
  }
  body.world-poker-near-me .series-header .action-btn:active {
    filter: brightness(1.2);
  }
  body.world-poker-near-me .series-header .action-btn:focus-visible {
    outline: 2px solid #8fd4ff;
    outline-offset: -6px;
  }
  body.world-poker-near-me .series-glyph {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
  }
  body.world-poker-near-me .no-events .series-glyph {
    width: 40px;
    height: 40px;
    flex: 0 0 40px;
    opacity: 0.75;
  }
  body.world-poker-near-me .series-header .action-btn__glyph {
    width: 20px;
    height: 20px;
    flex: 0 0 20px;
  }
  body.world-poker-near-me .series-header .follow-count {
    border-radius: 0;
    background: none;
    color: inherit;
  }

  .follow-btn {
    background: rgba(0, 212, 255, 0.12);
    border: 1px solid rgba(0, 212, 255, 0.3);
    color: #00D4FF;
  }


  body.world-poker-near-me .series-header .action-btn.follow-btn.following {
    color: #c8ffd2 !important;
    text-shadow: 0 0 8px rgba(125,196,255,0.7), 0 2px 4px rgba(0,0,0,0.7);
  }


  .follow-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 0;
    background: rgba(0, 212, 255, 0.2);
    font-size:12px;
    font-weight: 700;
    color: #00D4FF;
  }

  .share-btn {
    background: rgba(148, 163, 184, 0.08);
    border: 1px solid rgba(148, 163, 184, 0.2);
    color: #94a3b8;
  }


  /* Stats Grid */
  /* The grid moved to the panel body; the panel itself is a column of
     painted slices and must not be turned into a grid container. */

  body.world-poker-near-me .stats-grid .stat-card {
    display: grid;
    min-height: 48px;
    align-content: center;
    padding: 10px 0 !important;
    border: 0 !important;
    border-top: 1px solid #000 !important;
    border-radius: 0 !important;
    background: none !important;
    backdrop-filter: none !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08) !important;
  }

  .stat-label {
    font-size: 12px;
    font-weight: 600;
    color: #9fbacc;
    letter-spacing: 0.5px;
    margin-bottom: 6px;
  }

  .stat-value {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: #f1f5f9;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .stat-value.gold {
    color: #00D4FF;
  }

  .inline-type-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  /* Section Card */
  /* PAINT WHAT NEVER CHANGES (2026-09-29). Every section was a glass card:
     a 3% white fill, a 16px radius and a 12px backdrop blur. The frame is
     master art now, and a shared world rule that dresses anything called a
     card is switched off longhand by longhand at higher specificity so no
     frame sits on the painted frame. */
  body.world-poker-near-me .pnc-panel.section-card,
  body.world-poker-near-me .pnc-panel.stats-grid {
    width: min(100%, 900px);
    max-width: 900px;
    margin: 0 auto 28px;
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    background-color: transparent !important;
    background-image: none !important;
    backdrop-filter: none !important;
    box-shadow: none !important;
    overflow: visible !important;
    transform: none !important;
  }
  .section-card__body,
  .stats-grid__body {
    padding-top: 6px;
    padding-bottom: 18px;
  }
  /* Figures print as rows on the glass: label in lit blue on the left,
     value in engraved silver on the right, an engraved rule between them. */
  .stats-grid__body {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    column-gap: 28px;
  }

  .section-title {
    font-size: 18px;
    font-weight: 700;
    color: #f1f5f9;
    margin: 0 0 18px;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .event-count {
    font-size: 12px;
    font-weight: 600;
    color: #94a3b8;
    background: rgba(148, 163, 184, 0.1);
    padding: 4px 10px;
    border-radius: 0;
  }

  /* Venue Info */
  .venue-info {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .venue-row {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .venue-label {
    font-size: 13px;
    font-weight: 600;
    color: #9fbacc;
    min-width: 72px;
    flex-shrink: 0;
  }

  .venue-value {
    margin: 0;
    font-size: 15px;
    color: #e2e8f0;
    font-weight: 500;
  }
  .venue-value-link {
    color: #00D4FF;
    text-decoration: underline;
    text-decoration-color: rgba(0, 212, 255, 0.3);
    text-underline-offset: 2px;
    transition: text-decoration-color 0.2s;
  }
  .venue-value-link:hover {
    text-decoration-color: #00D4FF;
  }

  .venue-links {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 8px;
    padding-top: 14px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .venue-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: #60a5fa;
    text-decoration: none;
    font-size: 13px;
    font-weight: 600;
    transition: color 0.2s;
  }

  .venue-link:hover {
    color: #93bbfc;
  }
  .venue-link-primary {
    color: #00D4FF;
    background: rgba(0, 212, 255, 0.08);
    padding: 6px 12px;
    border-radius: 0;
    border: 1px solid rgba(0, 212, 255, 0.2);
  }
  .venue-link-primary:hover {
    color: #00D4FF;
    background: rgba(0, 212, 255, 0.15);
    border-color: rgba(0, 212, 255, 0.4);
  }

  .venue-link.external {
    color: #00D4FF;
  }

  .venue-link.external:hover {
    color: #70c0e8;
  }

  /* Events Table */
  .events-table-wrap {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    margin: 0 -28px;
    padding: 0 28px;
  }

  .events-table {
    width: 100%;
    border-collapse: collapse;
    min-width: 600px;
  }

  .events-table thead th {
    text-align: left;
    font-size:12px;
    font-weight: 700;
    color: #9fbacc;
    letter-spacing: 0.5px;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    white-space: nowrap;
  }

  .events-table tbody tr {
    transition: background 0.15s;
  }

  .events-table tbody tr:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  .events-table tbody td {
    padding: 12px 12px;
    font-size: 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.03);
    vertical-align: middle;
  }

  .event-num {
    color: #9fbacc;
    font-weight: 600;
    font-size: 13px;
    width: 40px;
  }

  .event-name {
    color: #e2e8f0;
    font-weight: 600;
    max-width: 280px;
  }

  .event-date {
    color: #94a3b8;
    white-space: nowrap;
    vertical-align: middle;
  }
  .event-date-main {
    display: block;
    color: #94a3b8;
    font-size: 13px;
    white-space: nowrap;
  }
  .event-time-sub {
    display: block;
    color: #60a5fa;
    font-size:12px;
    font-weight: 600;
    margin-top: 2px;
    white-space: nowrap;
    letter-spacing: 0.3px;
  }


  .event-buyin {
    color: #00D4FF;
    font-weight: 700;
    white-space: nowrap;
  }

  .event-game {
    color: #94a3b8;
    white-space: nowrap;
  }

  .event-format {
    color: #94a3b8;
    white-space: nowrap;
  }

  .event-remind {
    white-space: nowrap;
    text-align: right;
  }

  .event-remind-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    min-width: 96px;
    padding: 8px 12px;
    border-radius: 0;
    border: 1px solid #38bdf8;
    background: linear-gradient(180deg, #1d4ed8 0%, #10328c 100%);
    color: #f2f7ff;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
    cursor: pointer;
    white-space: nowrap;
  }

  .event-remind-btn:focus-visible {
    outline: 2px solid #86daff;
    outline-offset: 2px;
  }

  .event-row-clickable {
    cursor: pointer;
    user-select: none;
  }
  .event-row-clickable:hover {
    background: rgba(0, 212, 255, 0.06) !important;
  }
  .event-row-clickable.expanded {
    background: rgba(0, 212, 255, 0.08) !important;
    border-bottom-color: transparent;
  }
  .event-row-clickable.expanded td {
    border-bottom-color: transparent;
  }
  .expand-indicator {
    margin-left: 8px;
    font-size:12px;
    color: #9fbacc;
    vertical-align: middle;
  }
  .event-detail-row td {
    padding: 0 12px 16px !important;
    border-bottom: 1px solid rgba(0, 212, 255, 0.15) !important;
  }
  .event-detail-content {
    background: rgba(15, 23, 42, 0.6);
    border: 1px solid rgba(0, 212, 255, 0.15);
    border-radius: 0;
    padding: 16px 20px;
  }
  .event-detail-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 12px;
  }
  .detail-field {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .detail-field.full-width {
    grid-column: 1 / -1;
  }
  .detail-label {
    font-size:12px;
    font-weight: 700;
    color: #9fbacc;
    letter-spacing: 0.5px;
  }
  .detail-value {
    font-size: 14px;
    color: #e2e8f0;
    font-weight: 500;
  }
  .detail-highlight {
    color: #00D4FF;
    font-weight: 700;
  }
  .detail-late-reg {
    color: #38bdf8;
    font-weight: 600;
  }

  /* No Events */
  .no-events {
    text-align: center;
    padding: 40px 20px;
    color: #9fbacc;
  }

  .no-events svg {
    margin-bottom: 16px;
  }

  .no-events p {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: #94a3b8;
  }

  .no-events-sub {
    margin-top: 8px !important;
    font-size: 13px !important;
    font-weight: 400 !important;
    color: #9fbacc !important;
  }

  /* Leaderboard Section */
  .leaderboard-section {
    margin-bottom: 24px;
  }

  .subsection-title {
    font-size: 15px;
    font-weight: 700;
    color: #cbd5e1;
    margin: 0 0 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .leaderboard-table-wrap {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    margin: 0 -28px;
    padding: 0 28px;
  }

  .leaderboard-table {
    width: 100%;
    border-collapse: collapse;
    min-width: 400px;
  }

  .leaderboard-table thead th {
    text-align: left;
    font-size:12px;
    font-weight: 700;
    color: #9fbacc;
    letter-spacing: 0.5px;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    white-space: nowrap;
  }

  .leaderboard-table tbody tr {
    transition: background 0.15s;
  }

  .leaderboard-table tbody tr:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  .leaderboard-table tbody td {
    padding: 12px 12px;
    font-size: 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.03);
    vertical-align: middle;
  }

  .lb-rank {
    font-weight: 700;
    color: #94a3b8;
    width: 60px;
  }

  .rank-medal {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    font-size: 12px;
    font-weight: 800;
    color: #000;
  }

  .lb-player {
    font-weight: 600;
    color: #e2e8f0;
  }

  .podium-row .lb-player {
    font-weight: 700;
  }

  .lb-earnings {
    font-weight: 700;
    color: #8dccff;
    white-space: nowrap;
  }

  .lb-cashes {
    color: #94a3b8;
    font-weight: 600;
  }

  /* Individual Results */
  .individual-results-section {
    margin-top: 4px;
  }

  .ind-results-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0;
  }

  .ind-result-card {
    padding: 16px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    transition: background 0.15s;
  }

  .ind-result-card:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }

  .ind-result-card:first-child {
    padding-top: 0;
  }

  .ind-result-name {
    font-size: 15px;
    font-weight: 700;
    color: #f1f5f9;
    margin-bottom: 10px;
  }

  .ind-result-details {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }

  .ind-result-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .ind-result-label {
    font-size:12px;
    font-weight: 600;
    letter-spacing: 0.3px;
    color: #9fbacc;
  }

  .ind-result-winner {
    font-size: 14px;
    font-weight: 700;
    color: #00D4FF;
  }

  .ind-result-prize {
    font-size: 14px;
    font-weight: 700;
    color: #8dccff;
  }

  .ind-result-value {
    font-size: 14px;
    font-weight: 600;
    color: #e2e8f0;
  }

  /* Activity Feed */
  .activity-list {
    display: flex;
    flex-direction: column;
  }

  .activity-item {
    padding: 16px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  }

  .activity-item:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }

  .activity-item:first-child {
    padding-top: 0;
  }

  .activity-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }

  .activity-type-badge {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    border-radius: 0;
    border: 1px solid;
    font-size:12px;
    font-weight: 600;
    text-transform: capitalize;
  }

  .activity-time {
    font-size: 12px;
    color: #9fbacc;
    font-weight: 500;
    white-space: nowrap;
  }

  .activity-content {
    margin: 0;
    font-size: 14px;
    color: #cbd5e1;
    line-height: 1.5;
  }

  /* Loading */
  .series-summary {
  max-width: 900px;
  margin: 0 auto;
  padding: 24px 20px 0;
  color: #e2e8f0;
}
.series-summary h1 {
  font-size: 26px;
  line-height: 1.25;
  color: #fff;
  margin: 0 0 12px;
}
.series-summary dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 16px;
  margin: 0 0 12px;
  font-size: 15px;
}
.series-summary dl > div {
  display: contents;
}
.series-summary dt {
  color: rgba(148, 163, 184, 0.9);
  font-weight: 600;
}
.series-summary dd {
  margin: 0;
  color: #e2e8f0;
}
.series-summary p {
  font-size: 14px;
  color: rgba(148, 163, 184, 0.95);
  line-height: 1.6;
  margin: 0;
}
.series-summary a {
  color: #38bdf8;
}
.series-summary-schedule-heading {
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.4px;
  color: #e2e8f0;
  margin: 22px 0 10px;
}
.series-summary-schedule {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 9px;
}
.series-summary-schedule li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 11px 13px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 0;
  background: rgba(30, 41, 59, 0.42);
}
.sss-name { font-size: 13.5px; font-weight: 700; color: #f1f5f9; line-height: 1.35; }
.sss-when { font-size: 12.5px; color: #9fd8ff; font-weight: 600; }
.sss-terms { font-size: 12.5px; color: rgba(148, 163, 184, 0.9); }
.series-summary-more { margin-top: 12px !important; font-size: 13px !important; }
.loading-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 60vh;
  }

  .loading-spinner {
    width: 40px;
    height: 40px;
    border: 3px solid rgba(0, 212, 255, 0.15);
    border-top-color: #00D4FF;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .loading-text {
    margin-top: 16px;
    color: #94a3b8;
    font-size: 14px;
  }

  /* Error */
  .error-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 60vh;
    text-align: center;
  }

  .error-title {
    font-size: 24px;
    font-weight: 700;
    color: #f1f5f9;
    margin: 0 0 12px;
  }

  .error-text {
    color: #94a3b8;
    font-size: 15px;
    margin: 0 0 24px;
  }

  .back-link-btn {
    display: inline-flex;
    align-items: center;
    padding: 12px 24px;
    background: rgba(0, 212, 255, 0.12);
    border: 1px solid rgba(0, 212, 255, 0.3);
    border-radius: 0;
    color: #00D4FF;
    text-decoration: none;
    font-size: 14px;
    font-weight: 600;
    transition: all 0.2s;
  }

  .back-link-btn:hover {
    background: rgba(0, 212, 255, 0.22);
    border-color: #00D4FF;
  }

  /* Responsive */
  @media (max-width: 768px) {
    .series-page {
      padding: 12px 12px 40px;
    }

    .series-header {
      padding: 20px 18px;
    }

    .series-title {
      font-size: 22px;
    }

    .stats-grid {
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .stats-grid__body .stat-card {
      padding: 9px 0;
    }

    .stat-value {
      font-size: 16px;
    }

    .section-card__body {
      padding-bottom: 14px;
    }

    .events-table-wrap {
      margin: 0;
      padding: 0;
    }
    .events-table {
      min-width: 100%;
      display: block;
    }
    .events-table thead {
      display: none;
    }
    .events-table tbody {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .events-table tbody tr:not(.event-detail-row) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      padding: 16px;
      gap: 8px;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 0;
      position: relative;
    }
    .events-table tbody td {
      border: none;
      padding: 0;
    }
    .event-num {
      width: auto;
      font-size: 12px;
      background: rgba(255,255,255,0.1);
      padding: 2px 8px;
      border-radius: 0;
      color: #cbd5e1;
    }
    .event-name {
      flex: 1 1 calc(100% - 50px);
      max-width: none;
      font-size: 15px;
      margin-bottom: 8px;
    }
    .event-date {
      flex: 1 1 100%;
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 8px;
    }
    .event-date-main, .event-time-sub {
      display: inline-block;
      margin: 0;
    }
    .event-buyin {
      flex: 1 1 45%;
      font-size: 16px;
    }
    .event-gtd {
      flex: 1 1 45%;
      text-align: right;
    }
    .event-gtd::before {
      content: 'GTD ';
      font-size:12px;
      color: #9fbacc;
    }
    .event-game, .event-stack, .event-format {
      display: none; /* Keep mobile view clean, they can click to expand */
    }
    .event-remind {
      flex: 1 1 100%;
      margin-top: 8px;
      text-align: left;
    }
    .event-remind-btn {
      width: 100%;
    }
    .event-detail-row td {
      padding: 0 0 16px !important;
      border: none !important;
    }
    .event-row-clickable.expanded {
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
      background: rgba(0, 212, 255, 0.08) !important;
    }

    .leaderboard-table-wrap {
      margin: 0 -16px;
      padding: 0 16px;
    }

    .action-buttons {
      flex-direction: column;
    }

    .action-btn {
      justify-content: center;
    }

    .venue-row {
      flex-direction: column;
      gap: 2px;
    }

    .ind-result-details {
      flex-direction: column;
      gap: 10px;
    }

    .event-detail-grid {
      grid-template-columns: 1fr 1fr;
    }
  }

  @media (max-width: 480px) {
    .event-detail-grid {
      grid-template-columns: 1fr;
    }
    .stats-grid {
      grid-template-columns: 1fr;
    }

    .header-badges {
      gap: 8px;
    }

    .series-title {
      font-size: 20px;
    }
  }
`;
