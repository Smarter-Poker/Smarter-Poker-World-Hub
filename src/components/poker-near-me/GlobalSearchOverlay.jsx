import { formatVenueHours } from '../../lib/poker-near-me/venueHours.mjs';
import { localTours, localEvents, savedDiscovery } from '../../lib/poker-near-me/localDiscovery.mjs';
import { safeImageUrl } from '../../lib/security/imageHosts.js';
import { roomLogo } from '../../lib/poker-near-me/roomLogo.mjs';
/**
 * GlobalSearchOverlay.jsx — v3
 *
 * Google-style full-screen search overlay for Poker Near Me.
 *
 * v3 Fixes:
 *  - Live venue suggestions WHILE TYPING (debounced API, shows top 5 matches)
 *  - Map is OUTSIDE the scrollable body → cards always render below it
 *  - All result cards (venue/tour/series) open full-screen detail modal — no navigation
 *  - ESC closes detail modal first, then overlay
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { resolveNicknameQuery, parseSmartDiscoveryQuery, suggestDidYouMean } from '../../lib/poker-near-me/smartSearch.mjs';

import { getVenueOpenStatus, isVenueOpenAtMinutes } from '../../lib/poker-near-me/openNow.mjs';
import { useModalHistory } from '../../hooks/useModalHistory';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { fuzzyMatchScore } from './pnm-utils';
import { openNativeMaps } from '../../utils/openNativeMaps';
import { acquireScrollLock } from '../../lib/scrollLock';
import useAccessibleDialog from '../../hooks/useAccessibleDialog';
import PokerNearMeConsole, { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';
import { SavePlayerPlan } from './PlayerPlanningPanel';
import { validateSearchDocument } from '../../lib/poker-near-me/playerPlanning';
import {
  buyInLabel,
  cashGameEvidenceLabel,
  datesForTimeWindow,
  filterDailyTournamentRows,
  flattenDailyTournamentPayload,
  matchingCashGames,
  parseBuyInBounds,
  splitPlaceLabel,
} from '../../lib/poker-near-me/discoverySearch.mjs';
import { buildLiveCashGameIndex, findLiveCashGameEntry } from '../../lib/poker-near-me/liveCashGameData';
import { viewerTodayIso } from '../../lib/poker-near-me/pnmToday.mjs';
import { recordSearchGap } from '../../services/pokerNearMeSearchGaps';
import { pnmDevice } from '../../lib/poker-near-me/attribution';
import DiscoveryNextSteps from './DiscoveryNextSteps';
import { VENUE_SEARCH, pacedTimeout } from '../../lib/requestPace/pacedRouteBudget.mjs';

const VenueMap = dynamic(
  () => import('./VenueMap').catch(() => () => null),
  { ssr: false }
);

// ─── Popular city suggestions ───
const POPULAR_CITIES = [
  'Las Vegas, NV', 'Los Angeles, CA', 'Phoenix, AZ', 'Houston, TX', 'Miami, FL',
  'New York, NY', 'Chicago, IL', 'Denver, CO', 'Atlanta, GA', 'Seattle, WA',
  'San Francisco, CA', 'Dallas, TX', 'Orlando, FL', 'San Diego, CA', 'Tampa, FL',
  'Portland, OR', 'Nashville, TN', 'Austin, TX', 'New Orleans, LA', 'Philadelphia, PA',
  'Detroit, MI', 'Minneapolis, MN', 'Boston, MA', 'Sacramento, CA', 'Reno, NV',
  'Atlantic City, NJ', 'Biloxi, MS', 'Tunica, MS', 'Cherokee, NC', 'Tulsa, OK',
  'Oklahoma City, OK', 'Kansas City, MO', 'Salt Lake City, UT', 'Memphis, TN',
  'Charlotte, NC', 'Pittsburgh, PA', 'Cincinnati, OH', 'Cleveland, OH', 'Columbus, OH',
  'Shreveport, LA', 'Laughlin, NV', 'Henderson, NV',
];

// Venue kinds print in lit-blue console ink. The old per-kind tinted pills
// (gold, cyan, violet, pink, green) are gone: the console separates kinds with
// words, not colour, and pink is outside the Smarter.Poker schema.
const VENUE_TYPE_LABELS = {
  casino: 'Casino',
  card_room: 'Poker Club',
  poker_club: 'Poker Club',
  charity: 'Charity',
  tour_stop: 'Tour Stop',
  series: 'Series',
};
const venueTypeLabel = (venueType) => VENUE_TYPE_LABELS[venueType] || VENUE_TYPE_LABELS.card_room;

// ─── Natural Language Query Parser ───────────────────────────────────────────
// Parses queries like "tournaments next month in Illinois" into structured intents
const US_STATES = {
  alabama:'AL', alaska:'AK', arizona:'AZ', arkansas:'AR', california:'CA', colorado:'CO',
  connecticut:'CT', delaware:'DE', florida:'FL', georgia:'GA', hawaii:'HI', idaho:'ID',
  illinois:'IL', indiana:'IN', iowa:'IA', kansas:'KS', kentucky:'KY', louisiana:'LA',
  maine:'ME', maryland:'MD', massachusetts:'MA', michigan:'MI', minnesota:'MN', mississippi:'MS',
  missouri:'MO', montana:'MT', nebraska:'NE', nevada:'NV', 'new hampshire':'NH',
  'new jersey':'NJ', 'new mexico':'NM', 'new york':'NY', 'north carolina':'NC',
  'north dakota':'ND', ohio:'OH', oklahoma:'OK', oregon:'OR', pennsylvania:'PA',
  'rhode island':'RI', 'south carolina':'SC', 'south dakota':'SD', tennessee:'TN',
  texas:'TX', utah:'UT', vermont:'VT', virginia:'VA', washington:'WA',
  'west virginia':'WV', wisconsin:'WI', wyoming:'WY',
};
// Also accept abbreviations directly
const STATE_ABBREVS = Object.values(US_STATES || {});
// Everyday 2-letter words that collide with state codes — never treated as a state
// unless the user typed them in uppercase.
const LOCATIVE_STOPWORDS = ['me', 'it', 'my', 'no', 'so', 'to', 'on', 'as', 'of', 'is', 'be', 'do', 'we', 'us', 'up', 'if', 'or', 'an', 'am'];

// ─── Intent application helpers ───────────────────────────────────────────────
const GAME_TYPE_PATTERNS = {
  PLO: /omaha|plo/i,
  NLH: /hold\s*'?\s*em|holdem|nlh|no[\s-]?limit/i,
  Mixed: /mixed|horse|stud|dealer/i,
};
const GAME_TYPE_LABELS = {
  tournament: 'Tournament Venues',
  cash: 'Published Cash Games',
  live: 'Reported Live Games',
  PLO: 'PLO',
  NLH: "Hold'em",
  Mixed: 'Mixed Games',
};

// Parse 'YYYY-MM-DD' as a LOCAL date — new Date('2026-08-01') is UTC midnight, which
// reads back as the previous day in every US timezone.
function parseLocalDate(value) {
  if (!value) return null;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1
      && d.getDate() === Number(m[3]) ? d : null;
  }
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

// Turn a parsed time window into a local date range: start inclusive, end exclusive
function timeWindowRange(timeWindow) {
  if (!timeWindow) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  switch (timeWindow) {
    case 'today': return { start: today, end: addDays(today, 1) };
    case 'tomorrow': return { start: addDays(today, 1), end: addDays(today, 2) };
    case 'this_week': return { start: today, end: addDays(today, 7 - today.getDay()) };
    case 'next_week': {
      const start = addDays(today, 7 - today.getDay());
      return { start, end: addDays(start, 7) };
    }
    case 'this_weekend':
    case 'weekend': {
      const dow = today.getDay();
      const start = dow === 0 || dow >= 5 ? today : addDays(today, 5 - dow);
      return { start, end: addDays(start, dow === 0 ? 1 : dow === 6 ? 2 : 3) };
    }
    case 'next_month': {
      return { start: new Date(now.getFullYear(), now.getMonth() + 1, 1), end: new Date(now.getFullYear(), now.getMonth() + 2, 1) };
    }
    case 'sunday':
    case 'monday':
    case 'tuesday':
    case 'wednesday':
    case 'thursday':
    case 'friday':
    case 'saturday': {
      const weekdayOrder = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const targetDay = weekdayOrder.indexOf(timeWindow);
      const delta = (targetDay - today.getDay() + 7) % 7;
      const start = addDays(today, delta);
      return { start, end: addDays(start, 1) };
    }
    default: return null;
  }
}

// An explicit date filter requires published date evidence, not an unknown date.
function overlapsWindow(item, range) {
  if (!range) return true;
  const start = parseLocalDate(item?.start_date);
  if (!start) return false;
  const end = parseLocalDate(item?.end_date) || start;
  return start < range.end && end >= range.start;
}

function venueMatchesGameType(venue, gameType) {
  const pattern = GAME_TYPE_PATTERNS[gameType];
  if (!pattern) return true;
  const games = Array.isArray(venue?.games_offered) ? venue.games_offered : [];
  return games.some(g => pattern.test(String(g)));
}

function venueMatchesStakes(venue, stakes) {
  if (!stakes) return true;
  return (Array.isArray(venue?.stakes_cash) ? venue.stakes_cash : []).some(value => {
    const match = String(value).match(/\$?(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)/);
    return match && Number(match[1]) === stakes[0] && Number(match[2]) === stakes[1];
  });
}

// A fallback is a name/location suggestion, never evidence of current games.
// Require every query word to match a different published word so a single
// similar city token cannot turn an unrelated venue into a result.
function venueNameMatchScore(query, venue) {
  const words = String(query || '').toLowerCase().match(/[a-z0-9]+/g) || [];
  const targets = [venue?.name, venue?.city].filter(Boolean).join(' ').toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!words.length || words.length > 12 || !targets.length) return Infinity;
  const used = new Set();
  let score = 0;
  for (const word of words) {
    let best = Infinity;
    let selected = -1;
    targets.forEach((target, index) => {
      if (used.has(index)) return;
      const value = word.length < 3 ? (word === target ? 0 : Infinity) : fuzzyMatchScore(word, target);
      if (value <= (word.length >= 5 ? 2 : 1) && value < best) { best = value; selected = index; }
    });
    if (selected < 0) return Infinity;
    used.add(selected);
    score += best;
  }
  return score;
}

function tourMatchesDiscoveryFilters(tour, stateCode, range) {
  if (!stateCode && !range) return true;
  const stops = Object.keys(tour || {})
    .filter(key => /^(?:(?:stops|series)(?:_\d{4})?|upcoming_series)$/.test(key))
    .flatMap(key => Array.isArray(tour[key]) ? tour[key] : []);
  if (!stops.length) return !range && tour?.state === stateCode;
  return stops.some(stop => (!stateCode || (stop.state || tour.state) === stateCode)
    && (!range || overlapsWindow(stop, range)));
}

async function collectSearchVenuePages(first, url, readPage, isCurrent) {
  const rows = [];
  const seen = new Set();
  let page = first;
  for (let offset = 0; offset < 10000; offset += 200) {
    if (!isCurrent()) return null;
    const commercial = page?.data || page?.venues || (Array.isArray(page) ? page : null);
    if (page?.success === false || page?.degraded === true || !Array.isArray(commercial)) throw new Error('Venue Search Unavailable');
    if (first?.paging_source && page?.paging_source !== first.paging_source) throw new Error('Venue Search Source Changed');
    const homeGroups = Array.isArray(page?.home_groups) ? page.home_groups : [];
    const values = homeGroups.length > 0 ? [...commercial, ...homeGroups] : commercial;
    let added = 0;
    for (const value of values) {
      const key = value?.id == null ? value : String(value.id);
      if (!seen.has(key)) { seen.add(key); rows.push(value); added += 1; }
    }
    // `total` counts this projected page, not the national inventory. The
    // API owns exhaustion before social merges and visibility projections.
    if (page?.has_more === false) return rows;
    if (page?.has_more !== true && !values.length) return rows;
    if (values.length && !added) throw new Error('Venue Search Incomplete');
    const next = new URLSearchParams(url.split('?')[1]);
    next.set('offset', String(offset + 200));
    if (page?.paging_source === 'snapshot') next.set('listing_source', 'snapshot');
    page = await readPage(`/api/poker/venues?${next.toString()}`);
  }
  throw new Error('Venue Search Exceeds Complete Read Limit');
}

// Strip conversational framing before looking for state abbreviations. In
// particular, a dictated SHOW ME must not redirect the request to Maine.
// "poker in tampa", "best poker rooms near reno": a question about a place, not the
// name of a room. Looked up whole, it matched nothing in a city with three rooms.
const PLACE_QUESTION = /^(?:best\s+)?(?:live\s+)?(?:(?:poker|card)\s*(?:rooms?|clubs?|games?|houses?|places?)?|casinos?|rooms?|places?\s+to\s+play(?:\s+poker)?)\s+(?=(?:in|near|around)\s+(?!me\b)\S)/i;

function searchPhrase(raw) {
  return String(raw || '').trim()
    .replace(/[?!.]+$/, '')
    .replace(/^(?:please\s+)?(?:show(?:\s+me)?|find(?:\s+me)?|where\s+can\s+i\s+play|i(?:'m| am)\s+looking\s+for)\s+(?:an?\s+)?/i, '')
    .replace(/\bnear\s+me\b/gi, 'near me')
    .replace(/\bat\s+least\s+(?:a|an)\s+(?=\$?\d)/gi, 'at least ')
    .replace(/\s+/g, ' ').trim();
}

// Published hours are local to each venue. A partial evening is enough to
// list a room, but it is never evidence that its tables are currently live.
function openThisEvening(venue, now) {
  if (!venue?.timezone) return false;
  let clock;
  try {
    clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: venue.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(now);
  } catch { return false; }
  const [hours, minutes] = clock.split(':').map(Number);
  const first = Math.max(18 * 60, hours * 60 + minutes);
  // venueHours rejects sessions shorter than three hours. Check both
  // endpoints plus 9 PM so even a session wholly inside this window matches.
  return [first, 21 * 60, 1439].some(minute =>
    minute >= first && isVenueOpenAtMinutes(venue, minute, now));
}

function unavailableSearchFilter(raw) {
  if (/\b(?:driv(?:e|ing)\s+time|within\s+(?:an?|one|\d+(?:\.\d+)?)\s*(?:mins?|minutes?|hrs?|hours?))\b/i.test(raw)) return 'travel';
  if (/\b(?:still\s+register|late\s+reg(?:istration)?|registration\s+(?:is\s+)?(?:still\s+)?open)\b/i.test(raw)) return 'registration';
  return null;
}

function parseNaturalLanguageQuery(raw) {
  raw = searchPhrase(raw);
  const q = (raw || '').toLowerCase().trim();
  const result = { location: null, stateCode: null, timeWindow: null, gameType: null, tournament: false, stakes: null, buyIn: null, isNaturalLanguage: false, cleanQuery: raw };
  if (!q) return result;

  // Strip the distance before interpreting two-letter state codes (MI).
  const distance = q.match(/\bwithin\s+(\d+(?:\.\d+)?)\s*(?:mi|miles?)\b/i);
  if (distance) {
    const rest = String(raw).trim().slice(0,distance.index) + ' ' + String(raw).trim().slice(distance.index+distance[0].length);
    const parsed = parseNaturalLanguageQuery(rest.trim());
    return {...parsed, miles:Math.min(parsed.miles ?? Infinity, Number(distance[1])), isNaturalLanguage:true};
  }

  const placeQuestion = q.match(PLACE_QUESTION);
  if (placeQuestion) result.isNaturalLanguage = true;
  // Only a category at the start of the query has this meaning. Preserve
  // named events such as World Series of Poker as literal search terms.
  const collection = q.match(/^(?:poker\s+)?(series|tours)\b/);
  if (collection) { result.category = collection[1]; result.isNaturalLanguage = true; }
  result.liveOnly = /\b(?:running\s+now|live\s+(?:cash\s+)?games?)\b/.test(q);
  if (result.liveOnly) { result.gameType = 'live'; result.isNaturalLanguage = true; }
  // Detect game type intent
  if (/\bplo8?\b|\bomaha\b/.test(q)) { result.gameType = 'PLO'; result.isNaturalLanguage = true; }
  else if (/\b(?:nl|nlh|nlhe)\b|\b(?:texas\s+)?hold\s*'?\s*em\b|\bno[\s-]?limit\b/.test(q)) { result.gameType = 'NLH'; result.isNaturalLanguage = true; }
  else if (/\bmixed\b|\bhorse\b/.test(q)) { result.gameType = 'Mixed'; result.isNaturalLanguage = true; }
  else if (/\btournament[s]?\b|\btourney[s]?\b/.test(q)) { result.gameType = 'tournament'; result.isNaturalLanguage = true; }
  else if (/\bcash\s+game[s]?\b/.test(q)) { result.gameType = 'cash'; result.isNaturalLanguage = true; }
  else if (/\blive\s+game[s]?\b/.test(q)) { result.gameType = 'live'; result.isNaturalLanguage = true; }
  result.tournament = /\btournaments?\b|\btourneys?\b/.test(q);
  // Buy-in bounds ("under $100", "$100-$300", "over $500") are a tournament
  // filter: cash games publish stakes, not buy-ins.
  result.buyIn = parseBuyInBounds(q);
  if (result.buyIn) { result.tournament = true; result.isNaturalLanguage = true; }

  const stakes = q.match(/\$?(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)/);
  if (stakes && Number(stakes[1]) > 0 && Number(stakes[2]) >= Number(stakes[1])) {
    result.stakes = [Number(stakes[1]), Number(stakes[2])]; result.isNaturalLanguage = true;
  }

  // Detect time window
  if (/\bnext\s+month\b/.test(q)) { result.timeWindow = 'next_month'; result.isNaturalLanguage = true; }
  else if (/\bthis\s+week\b/.test(q)) { result.timeWindow = 'this_week'; result.isNaturalLanguage = true; }
  else if (/\bnext\s+week\b/.test(q)) { result.timeWindow = 'next_week'; result.isNaturalLanguage = true; }
  else if (/\bthis\s+weekend\b|\bweekend\b/.test(q)) { result.timeWindow = 'this_weekend'; result.isNaturalLanguage = true; }
  else if (/\btoday\b|\btonight\b/.test(q)) { result.timeWindow = 'today'; result.isNaturalLanguage = true; }
  else if (/\btomorrow\b/.test(q)) { result.timeWindow = 'tomorrow'; result.isNaturalLanguage = true; }

  const weekday = q.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (!result.timeWindow && weekday) { result.timeWindow = weekday[1]; result.isNaturalLanguage = true; }
  if (/\bnear\s+me\b/.test(q)) result.isNaturalLanguage = true;

  // Detect location — full state name first
  const stateText = String(raw || '').replace(/\bIN\b(?=\s+[a-z]{2,}\b)/gi, (word, index) =>
    /\b(?:in|near|around|at)\s+$/i.test(raw.slice(0, index)) ? word : 'in');
  const explicitState = (stateText.match(/\b[A-Z]{2}\b/g) || []).find(code => STATE_ABBREVS.includes(code));
  if (explicitState) { result.stateCode = explicitState; result.location = explicitState; result.isNaturalLanguage = true; }
  const locationQuery = q.replace(/\btexas\s+hold\s*'?\s*em\b/g, '');
  for (const [name, code] of result.stateCode ? [] : Object.entries(US_STATES || {}).sort((a, b) => b[0].length - a[0].length)) {
    if (new RegExp(`\\b${name}\\b`).test(locationQuery)) { result.stateCode = code; result.location = name; result.isNaturalLanguage = true; break; }
  }
  // Then 2-letter abbreviation (e.g. "in IL", " IL ")
  // Matching ANY bare 2-letter token turned everyday words into states:
  // "poker in vegas" -> IN (Indiana), "me"/"or"/"ok"/"hi"/"la"/"de"/"pa" likewise.
  // A token now only counts as a state code when it either follows a locative preposition
  // ("in IL", "near NV") or is UPPERCASE in the user's raw (un-lowercased) query.
  // "reno, nv": a two-letter code after a comma is a state in any letter case.
  const cityState = !result.stateCode && q.match(/,\s*([a-z]{2})$/);
  if (cityState && STATE_ABBREVS.includes(cityState[1].toUpperCase())) {
    result.stateCode = cityState[1].toUpperCase(); result.location = result.stateCode; result.isNaturalLanguage = true;
  }
  if (!result.stateCode) {
    const candidates = [];
    const locative = /\b(?:in|near|around|at)\s+([a-z]{2})\b/g;
    let m;
    while ((m = locative.exec(q)) !== null) {
      // A conversational "near me" never sets Maine. Use "in ME" for the state.
      if (LOCATIVE_STOPWORDS.includes(m[1])) continue;
      candidates.push(m[1].toUpperCase());
    }
    const rawUpper = stateText.match(/\b[A-Z]{2}\b/g) || [];
    for (const token of rawUpper) candidates.push(token);
    for (const abbr of candidates) {
      if (STATE_ABBREVS.includes(abbr)) { result.stateCode = abbr; result.location = abbr; result.isNaturalLanguage = true; break; }
    }
  }

  // Build a clean keyword-only query for the API (strip NL words)
  if (result.isNaturalLanguage) {
    let clean = (result.buyIn ? q.replace(result.buyIn.matched, ' ') : q)
      .replace(placeQuestion ? placeQuestion[0] : '', '')
      .replace(/\b(?:on\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, '')
      .replace(/\b(?:running now|live (?:cash )?games?|poker near me|mtt)\b/g, '')
      .replace(/\bbuy[\s-]?ins?\b|\bdaily\b/g, '')
      .replace(/\bnext\s+month\b|\bthis\s+week\b|\bnext\s+week\b|\bthis\s+weekend\b|\bweekend\b|\btoday\b|\btonight\b|\btomorrow\b/g, '')
      .replace(/\$?\d+(?:\.\d+)?\s*\/\s*\$?\d+(?:\.\d+)?/g, '')
      .replace(/(?:\b(?:at least|over|above|min(?:imum)?)\s+)?\$\d[\d,]*(?:\.\d+)?\s*[km]?\+?\s*(?:gtd|guaranteed|guarantee)\b|\b(?:gtd|guaranteed|guarantee)\s*\$\d[\d,]*(?:\.\d+)?\s*k?\+?/gi, '')
      .replace(/\bopen\s+now\b|\bopen\s+late\b|\bopen\s*24\s*(?:\/\s*7|hours?|hrs?)\b|\b24\s*\/\s*7\b|\b24\s*hours?\b/gi, '')
      .replace(/\bplo8?\b|\bomaha\b|\b(?:nl|nlh|nlhe)\b|\b(?:texas\s+)?hold\s*'?\s*em\b|\bno[\s-]?limit\b|\bmixed\b|\bhorse\b/g, '')
      .replace(/\btournament[s]?\b|\btourneys?\b|\bcash\s+games?\b|\blive\s+games?\b|\bgames?\b/g, '')
      .replace(/\b(in|at|near|around|for|the|show|me|all|find|with)\b/g, '')
      .replace(/\s+/g, ' ').trim();
    // Remove the state name from the clean query too (it gets passed as a separate filter)
    if (collection) clean = clean.replace(collection[0], '').trim();
    if (result.location) clean = clean.replace(new RegExp(`\\b${result.location}\\b`, 'gi'), '').trim();
    result.cleanQuery = clean.replace(/^[\s,]+|[\s,]+$/g, '');
  }

  return result;
}

// ─── Painted system ───
// Every well, holder, plate and panel slice below comes from the approved
// console kit (PokerNearMeConsole). No vector glyphs, tinted pills or CSS
// gradients: only live DOM text is printed, in the console inks.
// Stored recent searches are lower-case keys. They print in Title Case with
// poker and tour acronyms kept whole: "wsop" prints WSOP, not Wsop.
const QUERY_ACRONYMS = new Set(['wsop', 'wsopc', 'wpt', 'mspt', 'rgps', 'pgt', 'napt', 'fpn', 'nlh', 'plo', 'ept', 'hpt']);
function formatStoredQuery(value) {
  return String(value || '').replace(/[A-Za-z][A-Za-z'.]*/g, (word) => {
    const lower = word.toLowerCase();
    if (QUERY_ACRONYMS.has(lower)) return lower.toUpperCase();
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
}

const TIME_WINDOW_LABELS = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  this_week: 'This Week',
  next_week: 'Next Week',
  this_weekend: 'This Weekend',
  weekend: 'This Weekend',
  next_month: 'Next Month',
  sunday: 'Sunday',
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
};

// Series date range, built on the file's existing local-date parser.
function formatDateRange(startValue, endValue) {
  const start = parseLocalDate(startValue);
  if (!start) return '';
  const end = parseLocalDate(endValue);
  const opts = { month: 'short', day: 'numeric', year: 'numeric' };
  if (!end || end.getTime() === start.getTime()) return start.toLocaleDateString('en-US', opts);
  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : opts);
  return `${startLabel} - ${end.toLocaleDateString('en-US', opts)}`;
}

function formatMoney(value) {
  if (value == null || value === '') return '';
  const num = Number(String(value).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num) || num <= 0) return String(value);
  return '$' + num.toLocaleString('en-US');
}

// ═══════════════════════════════════════════════════════════
// DETAIL MODAL
// ═══════════════════════════════════════════════════════════
function DetailModal({ item, type, onClose, onNavigate }) {
  const { dialogRef, initialFocusRef } = useAccessibleDialog({
    open: Boolean(item),
    onClose,
  });
  if (!item) return null;
  const isVenue = type === 'venue';
  const isTour = type === 'tour';
  const isSeries = type === 'series';
  const venueHours = formatVenueHours(item);
  const seriesDates = isSeries ? formatDateRange(item.start_date, item.end_date) : '';
  // Deep link out of the overlay — result cards only ever opened this modal, so
  // /hub/series/[id], /hub/tours/[code] and /hub/venues/[id] were unreachable from search.
  const detailPath = isSeries
    ? (item.id != null ? `/hub/series/${encodeURIComponent(item.id)}` : '')
    : isTour
    ? (item.tour_code ? `/hub/tours/${encodeURIComponent(item.tour_code)}` : '')
    : (item.id != null ? `/hub/venues/${encodeURIComponent(item.id)}` : '');
  const kindLabel = isVenue ? venueTypeLabel(item.venue_type) : isTour ? (item.tour_code || 'Tour') : 'Series';
  const logo = safeImageUrl(item.logo_url) || '';
  const city = [item.city, item.state].filter(Boolean).join(', ');
  const phone = item.phone || item.phone_number || '';
  const address = item.address || '';
  const website = item.website || item.website_url || '';
  const name = item.name || item.tour_name || item.series_name || '';
  const initials = (item.name || item.tour_name || item.series_name || 'V')
    .split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  const trustScore = isVenue ? parseFloat(item.trust_score) : NaN;
  // Directions routes through the shared device-aware helper — the
  // hardcoded maps.apple.com link sent Android and desktop users
  // through Apple Maps regardless of platform or saved preference.
  const openDirections = address ? () => {
    const latNum = parseFloat(item.latitude ?? item.lat);
    const lngNum = parseFloat(item.longitude ?? item.lng);
    openNativeMaps({
      address: [item.name, address, city].filter(Boolean).join(' '),
      lat: Number.isFinite(latNum) ? latNum : undefined,
      lng: Number.isFinite(lngNum) ? lngNum : undefined,
      mode: 'directions',
    });
  } : null;
  const openFullDetails = detailPath && onNavigate ? () => onNavigate(detailPath) : null;
  // The console foot paints both action plates or neither. With both actions
  // available they take the plates; a lone action prints as a lit word.
  const plates = openDirections && openFullDetails
    ? {
      secondary: { label: 'Directions', onClick: openDirections },
      primary: { label: 'View Full Details', onClick: openFullDetails, ink: 'white' },
    }
    : undefined;
  const loneAction = plates
    ? null
    : openFullDetails
      ? { label: 'View Full Details', onClick: openFullDetails }
      : openDirections
        ? { label: 'Directions', onClick: openDirections }
        : null;

  return (
    <div
      ref={dialogRef}
      className="gso-detail-console"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gso-detail-title"
      tabIndex={-1}
      style={{ position: 'absolute', inset: 0, zIndex: 10010, display: 'flex', flexDirection: 'column', animation: 'gso-modal-in 0.22s ease' }}
    >
      {/* Header */}
      <div className="gso-detail-console__header" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
        <button ref={initialFocusRef} type="button" onClick={onClose} className="gso-painted-icon-button sp-icon-btn" style={{ '--sp-btn-size': '44px' }} aria-label="Close details">
          <PokerNearMeConsoleIcon name="back" />
        </button>
      </div>
      {/* Body: one painted console. Its head names the kind of record, the
          body prints the live fields, the foot carries the two actions. */}
      <div className="gso-detail-console__scroll">
        <PokerNearMeConsole
          as="article"
          className="gso-detail-console__card"
          title={isVenue ? 'Venue Details' : isTour ? 'Tour Details' : 'Series Details'}
          titleId="gso-detail-title"
          pill={kindLabel}
          pillInk="blue"
          crest="locator"
          foot={plates ? 'plates' : 'foot'}
          plates={plates}
        >
          <div className="gso-detail__identity">
            <LogoHolder key={logo || initials} src={logo} text={initials} size="detail" />
            <div className="gso-detail__identity-copy">
              <p className="gso-detail__name pnc-ink--silver">{name}</p>
              {city ? <p className="gso-detail__city">{city}</p> : null}
            </div>
          </div>
          <dl className="gso-detail__rows">
            {address && <DetailRow label="Address" value={address} />}
            {phone && <DetailRow label="Phone" value={phone} href={`tel:${String(phone).replace(/[^0-9+]/g, '')}`} />}
            {website && <DetailRow label="Website" value={website.replace(/^https?:\/\//, '')} href={website} />}
            {isVenue && venueHours && <DetailRow label="Hours" value={venueHours} />}
            {isVenue && item.games_offered?.length > 0 && <DetailRow label="Games" value={item.games_offered.slice(0, 6).join(' · ')} />}
            {isTour && item.regions?.length > 0 && <DetailRow label="Regions" value={item.regions.join(' · ')} />}
            {/* GAP FIX: a Series result used to open a panel with a title, a city and a
                badge — every field /api/poker/series returns was ignored. */}
            {isSeries && seriesDates && <DetailRow label="Dates" value={seriesDates} />}
            {isSeries && item.venue && <DetailRow label="Venue" value={item.venue} />}
            {isSeries && item.total_events > 0 && <DetailRow label="Events" value={`${item.total_events} Event${item.total_events === 1 ? '' : 's'}`} />}
            {isSeries && item.main_event_buyin && <DetailRow label="Main Event Buy-In" value={formatMoney(item.main_event_buyin)} />}
            {isSeries && item.main_event_guaranteed && <DetailRow label="Main Event Guarantee" value={formatMoney(item.main_event_guaranteed)} />}
            {Number.isFinite(trustScore) && trustScore > 0 && <DetailRow label="Trust Score" value={`${trustScore.toFixed(1)} Of 5`} />}
          </dl>
          {/* Tour stops */}
          {isTour && Array.isArray(item.stops_2026) && item.stops_2026.length > 0 && (
            <section className="gso-detail__stops" aria-labelledby="gso-detail-stops-title">
              <h3 id="gso-detail-stops-title" className="gso-detail__stops-title">2026 Stops</h3>
              <dl className="gso-detail__rows">
                {item.stops_2026.slice(0, 15).map((stop, i) => (
                  <DetailRow key={i} label={stop.name || stop.location} value={stop.dates || 'Dates Not Listed'} />
                ))}
              </dl>
            </section>
          )}
          {loneAction || phone ? (
            <div className="gso-detail__actions">
              {loneAction ? (
                <button type="button" className="gso-lit-action pnc-ink--white" onClick={loneAction.onClick}>{loneAction.label}</button>
              ) : null}
              {phone ? <a className="gso-lit-action pnc-ink--green" href={`tel:${String(phone).replace(/[^0-9+]/g, '')}`}>Call</a> : null}
            </div>
          ) : null}
        </PokerNearMeConsole>
      </div>
    </div>
  );
}

// One label and one value per row on the glass: lit blue label, silver value.
function DetailRow({ label, value, href }) {
  const external = Boolean(href) && !href.startsWith('tel');
  return (
    <div className="gso-detail-row">
      <dt className="gso-detail-row__label">{label}</dt>
      <dd className="gso-detail-row__value">
        {href ? (
          <a className="gso-detail-row__link" href={href} target={external ? '_blank' : undefined} rel="noopener noreferrer">{value}</a>
        ) : value}
      </dd>
    </div>
  );
}

// A logo sits in the painted utility well. With no logo (or a broken one) a
// complete painted pictogram stands alone, so a holder never nests a holder.
function LogoHolder({ src, icon, text, size = 'result' }) {
  const [failed, setFailed] = useState(false);
  // Guarded here so a caller cannot forget: the tour result used to hand this
  // tour.logo_url raw while its two siblings in this file guarded theirs.
  src = safeImageUrl(src) || '';
  if (!src || failed) return null;
  return (
    <span className={`gso-holder gso-holder--${size}`} aria-hidden="true">
      <img src={roomLogo(src)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
    </span>
  );
}

// ─── Result Cards ───
// Each result is the compact three-slice panel from the console kit (head,
// repeating rail, foot) with one full-width button printed on its glass.
function ResultPanel({ className, isSelected, onActivate, holder, name, kind, place, note }) {
  return (
    <PokerNearMePanelShell as="div" className={isSelected ? 'gso-result is-selected' : 'gso-result'} bodyClassName="gso-result__body">
      <button type="button" className={className} onClick={onActivate}>
        {holder}
        <span className="gso-result__copy">
          <span className="gso-result__name">{name}</span>
          <span className="gso-result__meta">
            <span className="gso-result__kind pnc-ink--blue">{kind}</span>
            {place ? <span className="gso-result__place">{place}</span> : null}
          </span>
          {note ? <span className="gso-result__place" data-pnm-cash-evidence="true">{note}</span> : null}
        </span>
      </button>
    </PokerNearMePanelShell>
  );
}

function VenueResultCard({ venue, onClick, isSelected = false }) {
  const city = [venue.city, venue.state].filter(Boolean).join(', ');
  const logo = safeImageUrl(venue.logo_url) || '';
  return (
    <ResultPanel
      className="gso-result-card gso-result-card--venue"
      isSelected={isSelected}
      onActivate={(e) => onClick?.(venue, e)}
      holder={<LogoHolder key={logo || 'home'} src={logo} icon="home" />}
      name={venue.name}
      kind={venueTypeLabel(venue.venue_type)}
      place={city}
      note={venue._cashEvidence || ''}
    />
  );
}

function TourResultCard({ tour, onClick, isSelected = false }) {
  return (
    <ResultPanel
      className="gso-result-card gso-result-card--tour"
      isSelected={isSelected}
      onActivate={(e) => onClick?.(tour, e)}
      holder={<LogoHolder key={tour.logo_url || tour.tour_code || 'tour'} src={tour.logo_url} text={tour.tour_code || 'Tour'} />}
      name={tour.tour_name || tour.tour_code}
      kind="Tour"
      place={tour.regions?.slice(0, 2).join(' · ') || 'Traveling Tour'}
    />
  );
}

function SeriesResultCard({ series, onClick, isSelected = false }) {
  const city = [series.city, series.state].filter(Boolean).join(', ');
  return (
    <ResultPanel
      className="gso-result-card gso-result-card--series"
      isSelected={isSelected}
      onActivate={(e) => onClick?.(series, e)}
      holder={<LogoHolder icon="calendar" />}
      name={series.name || series.series_name}
      kind="Series"
      place={city}
    />
  );
}

function SectionHeader({ icon, label, count }) {
  return (
    <div className="gso-section-head">
      {icon ? <PokerNearMeConsoleIcon name={icon} className="gso-section-head__icon" /> : null}
      <span className="gso-section-head__label">{label}</span>
      {count > 0 ? <span className="gso-section-head__count">{count}</span> : null}
    </div>
  );
}

function SearchSkeletons() {
  return (
    <div className="gso-skeletons" role="status" aria-live="polite">
      <span className="gso-visually-hidden">Searching</span>
      {[1, 2, 3, 4, 5].map(i => (
        <div className="gso-console-skeleton" key={i} aria-hidden="true" style={{ animationDelay: `${i * 0.1}s` }} />
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
export default function GlobalSearchOverlay({
  isOpen, onClose,
  searchQuery, onSearchChange,
  allTours: pageTours = [], allSeries: pageSeries = [],
  searchHistory = [], onHistorySelect, accountId,
  cachedFetch, trackSearchEvent,
  locationLabel = '', center, radius = 50, rooms = [],
}) {
  const router = useRouter();
  const inputRef = useRef(null);
  const [phase, setPhase] = useState('input'); // 'input' | 'results'
  const [localQuery, setLocalQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [venueResults, setVenueResults] = useState([]);
  const [tourResults, setTourResults] = useState([]);
  const [seriesResults, setSeriesResults] = useState([]);
  // Daily tournaments matched by date, buy-in and game: { rows, unknown, dates }.
  const [dailyResults, setDailyResults] = useState(null);
  const [lastNoResultKind, setLastNoResultKind] = useState('cash');
  const [citySuggestions, setCitySuggestions] = useState([]);
  const [recentSearches, setRecentSearches] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [detailItem, setDetailItem] = useState(null);
  const [nlIntent, setNlIntent] = useState(null); // parsed natural language intent
  const [storedLocation, setUserLocation] = useState(null);
  const userLocation = center === undefined ? storedLocation : center;
  // A failed venue request is an error state, never an empty result set.
  const [searchError, setSearchError] = useState(false);
  const [missingFilterCoverage, setMissingFilterCoverage] = useState(0);
  const [visibleResultCount, setVisibleResultCount] = useState(20);
  const [nameMatchFallback, setNameMatchFallback] = useState(false);
  // The radius that held nothing when the search was widened to everywhere.
  const [widenedFrom, setWidenedFrom] = useState(null);
  const [widenedTo, setWidenedTo] = useState(null);
  const debounceRef = useRef(null);
  // [BUG FIX] AbortController ref — cancels stale in-flight venue suggestion fetches
  const abortControllerRef = useRef(null);
  // Monotonic submit counter — only the newest submit may clear the loading flag
  const submitSeqRef = useRef(0);
  const catalogRef = useRef(null);
  const catalogReadRef = useRef(null);
  const savedSearchRef = useRef(null);
  // A11Y: dialog element (focus trap) + the control that had focus before opening
  const dialogRef = useRef(null);
  const restoreFocusRef = useRef(null);
  // The search surface (made inert under the nested detail) and the control
  // that opened the detail, which takes focus back when the detail closes.
  const surfaceRef = useRef(null);
  const detailReturnFocusRef = useRef(null);
  // The one scrolling list. Switching between suggestions and results starts
  // it at the top instead of keeping the previous phase's scroll offset.
  const bodyRef = useRef(null);

  // The former device-wide list has no owner. Never assign it to whoever signs in next.
  const recentScope = accountId && !String(accountId).startsWith('anon-') ? ':account:' + accountId : ':guest';
  // Load recent searches and GPS from localStorage on mount
  useEffect(() => {
    const syncRecents = () => {
      try {
        const stored = JSON.parse(localStorage.getItem('pnm_recent_searches' + recentScope) || '[]');
        setRecentSearches(Array.isArray(stored) ? stored.filter(q => typeof q === 'string' && q.trim()).slice(0, 5) : []);
      } catch { setRecentSearches([]); }
    };
    
    const syncGPS = () => {
      setUserLocation(savedDiscovery());
    };

    // Initial load
    syncRecents();
    syncGPS();

    // [GSO1 FIX] Zombie listener bug: addEventListener was called with an anonymous arrow function
    // but cleanup called removeEventListener with named functions (syncRecents, syncGPS) —
    // two different function references, so the listener was NEVER actually removed.
    // Now we use stable named handlers for both attach and cleanup.
    const handleStorage = (e) => {
      if (e.key === null || e.key === 'pnm_recent_searches' + recentScope) syncRecents();
      if (e.key === 'sp-user-gps') syncGPS();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('pnm_recent_searches_updated', syncRecents);
    window.addEventListener('sp_user_gps_updated', syncGPS);
    
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('pnm_recent_searches_updated', syncRecents);
      window.removeEventListener('sp_user_gps_updated', syncGPS);
    };
  }, [recentScope]);

  // Reset & focus when opened; abort in-flight fetches when closed
  useEffect(() => {
    let submitTimer;
    let focusTimer;
    if (isOpen) {
      savedSearchRef.current = null;
      try {
        const saved = new URLSearchParams(window.location.search).get('pnm_planning');
        if (saved) savedSearchRef.current = validateSearchDocument(JSON.parse(saved));
      } catch (_) { savedSearchRef.current = { invalid: true }; setSearchError(true); }
      const restoredQuery = savedSearchRef.current?.query ?? searchQuery ?? '';
      setLocalQuery(restoredQuery);
      if (restoredQuery || savedSearchRef.current) {
        setPhase('results');
        submitTimer = setTimeout(() => handleSubmit(null, restoredQuery), 10);
      } else {
        setPhase('input');
        setVenueResults([]); setTourResults([]); setSeriesResults([]); setDailyResults(null);
        setCitySuggestions([]);
      }
      setDetailItem(null);
      setSearchError(false);
      setNameMatchFallback(false);
      focusTimer = setTimeout(() => inputRef.current?.focus(), 120);
    } else {
      // [BUG FIX] Cancel any pending debounce + in-flight fetch when overlay closes
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortControllerRef.current) { abortControllerRef.current.abort(); abortControllerRef.current = null; }

      // --- NEW: Search Analytics Telemetry for abandoned searches
      if (trackSearchEvent && localQuery && localQuery.trim().length > 2 && venueResults.length === 0 && tourResults.length === 0 && seriesResults.length === 0) {
          trackSearchEvent('abandoned_search_query', { query: localQuery, timestamp: Date.now() });
      }
    }
    return () => {
      clearTimeout(submitTimer);
      clearTimeout(focusTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      ++submitSeqRef.current;
      abortControllerRef.current?.abort();
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ESC key — only listen while the overlay is actually open so pressing
  // Escape elsewhere on the page never triggers a hidden overlay's onClose.
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      // Nested dialogs such as the fullscreen map own the first Escape. Their
      // capture-phase handler prevents the event; do not also dismiss the
      // entire search overlay on that same keypress.
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (detailItem) setDetailItem(null);
        else onClose?.();
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !detailItem) {
        const tag = String(e.target?.tagName || '').toUpperCase();
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !e.target?.isContentEditable) {
          e.preventDefault();
          inputRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, detailItem]);

  // Lock body scroll
  useEffect(() => {
    if (!isOpen) return undefined;
    return acquireScrollLock('PokerNearMeGlobalSearch');
  }, [isOpen]);

  // Clear ephemeral search text & results when overlay closes (!isOpen) or restores from bfcache
  useEffect(() => {
    if (!isOpen) {
      savedSearchRef.current = null;
      setLocalQuery('');
      setPhase('input');
      setVenueResults([]);
      setTourResults([]);
      setSeriesResults([]);
      setDailyResults(null);
      setCitySuggestions([]);
      setSelectedIndex(-1);
      setDetailItem(null);
      setNlIntent(null);
      setSearchError(false);
      setNameMatchFallback(false);
      setIsLoading(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPageShow = (event) => {
      if (event?.persisted) {
        savedSearchRef.current = null;
        setLocalQuery('');
        onSearchChange?.('');
        setPhase('input');
        setVenueResults([]);
        setTourResults([]);
        setSeriesResults([]);
        setDailyResults(null);
        setCitySuggestions([]);
        setSelectedIndex(-1);
        setDetailItem(null);
        setNlIntent(null);
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [onSearchChange]);

  // Mobile phase 3: the phone back gesture closes the search instead of
  // leaving the page. The overlay stays full-screen on purpose (the input is
  // pinned under the status bar, above the keyboard); a bottom sheet would
  // put the field behind the keyboard.
  useModalHistory(!!isOpen, onClose);

  // A11Y FIX: the shell declares role="dialog" aria-modal="true" and locks body scroll, but
  // nothing constrained Tab — a keyboard or screen-reader user tabbing past the last result
  // landed on the scroll-locked page behind the overlay. Cycle Tab inside the dialog and
  // hand focus back to whatever opened it on close.
  useEffect(() => {
    if (!isOpen) return;
    if (typeof document !== 'undefined') {
      restoreFocusRef.current = document.activeElement;
    }
    const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const handleTab = (e) => {
      if (e.key !== 'Tab') return;
      const root = dialogRef.current;
      if (!root) return;
      // A nested detail makes the search surface inert and aria-hidden. Those
      // controls cannot take focus, so they can never be the wrap target:
      // counting them stranded Tab on the detail's last control.
      const items = Array.from(root.querySelectorAll(FOCUSABLE)).filter(
        el => (el.offsetParent !== null || el === document.activeElement)
          && !el.closest('[inert], [aria-hidden="true"]')
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!root.contains(active)) {
        e.preventDefault();
        first.focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTab, true);
    return () => {
      document.removeEventListener('keydown', handleTab, true);
      const prev = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        try { prev.focus(); } catch { /* ignore */ }
      }
    };
  }, [isOpen]);

  // The search reads the published series and tours itself. Each page keeps its
  // own list for its own panel: one is cut to the player's radius, the other is
  // filtered by the typed sentence, so both hid series that exist (2026-12-30).
  const loadCatalog = useCallback(() => {
    if (catalogRef.current) return Promise.resolve(true);
    if (!catalogReadRef.current) {
      const readList = async (url, key) => {
        const payload = cachedFetch ? await cachedFetch(url) : await fetch(url).then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        });
        const rows = payload?.data || payload?.[key];
        if (payload?.success === false || !Array.isArray(rows)) throw new Error('Catalog Unavailable');
        return rows;
      };
      catalogReadRef.current = Promise.all([
        readList('/api/poker/series?upcoming=true&limit=200', 'series'),
        readList('/api/poker/tours?include_series=true', 'tours'),
      ]).then(([series, tours]) => { catalogRef.current = { series, tours }; return true; })
        .catch((error) => { console.warn('[GlobalSearch] Series and tours could not be read:', error); return false; })
        .finally(() => { catalogReadRef.current = null; });
    }
    return catalogReadRef.current;
  }, [cachedFetch]);
  useEffect(() => { if (isOpen) loadCatalog(); }, [isOpen, loadCatalog]);

  // In-memory fuzzy match tours
  const matchTours = useCallback((q, limit = 8, miles = radius) => {
    const allTours = catalogRef.current?.tours || pageTours;
    const candidates = localTours(allTours, userLocation, miles, rooms);
    if (!q.trim()) return candidates.slice(0, limit);
    return candidates
      .map(t => {
        const score = Math.min(
          fuzzyMatchScore(q, t.tour_name),
          fuzzyMatchScore(q, t.tour_code),
          ...(Array.isArray(t.regions) ? t.regions.map(r => fuzzyMatchScore(q, r)) : [Infinity]),
          ...(Array.isArray(t.stops_2026) ? t.stops_2026.map(s => Math.min(fuzzyMatchScore(q, s.location), fuzzyMatchScore(q, s.name))) : [Infinity])
        );
        return { item: t, score };
      })
      .filter(t => t.score <= 2) // Threshold
      .sort((a, b) => a.score - b.score)
      .map(t => t.item)
      .slice(0, limit);
  }, [pageTours, userLocation, radius, rooms]);

  // In-memory fuzzy match series
  const matchSeries = useCallback((q, limit = 8, miles = radius) => {
    const allSeries = catalogRef.current?.series || pageSeries;
    const candidates = localEvents(allSeries, userLocation, miles, rooms);
    if (!q.trim()) return candidates.slice(0, limit);
    return candidates
      .map(s => {
        const score = Math.min(
          fuzzyMatchScore(q, s.name),
          fuzzyMatchScore(q, s.series_name),
          fuzzyMatchScore(q, s.city),
          fuzzyMatchScore(q, s.state),
          fuzzyMatchScore(q, s.venue_name)
        );
        return { item: s, score };
      })
      .filter(s => s.score <= 2) // Threshold
      .sort((a, b) => a.score - b.score)
      .map(s => s.item)
      .slice(0, limit);
  }, [pageSeries, userLocation, radius, rooms]);

  // Handle typing — live suggestions for ALL types
  const handleInputChange = useCallback((e) => {
    const val = e.target.value;
    setLocalQuery(val);
    setDailyResults(null);
    onSearchChange?.(val);
    // Typing invalidates any arrowed-to row — Enter must not fire a stale selection
    setSelectedIndex(-1);
    setSearchError(false);
    setMissingFilterCoverage(0);
    setVisibleResultCount(20);
    setNameMatchFallback(false);
    setWidenedFrom(null);
    savedSearchRef.current = null;
    const typedUrl = new URL(window.location.href);
    typedUrl.searchParams.delete('pnm_planning');
    window.history.replaceState(null, '', typedUrl.pathname + typedUrl.search);
    // A keystroke invalidates both submit and typeahead ownership immediately.
    // Debouncing a replacement request must not leave the old one authoritative.
    ++submitSeqRef.current;
    setIsLoading(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortControllerRef.current) abortControllerRef.current.abort();

    if (!val.trim()) {
      setPhase('input');
      setVenueResults([]); setTourResults([]); setSeriesResults([]); setDailyResults(null);
      setCitySuggestions([]);
      return;
    }

    // A literal distance must not briefly show broader results while typing.
    if (unavailableSearchFilter(val) || /\bwithin\s+\d+(?:\.\d+)?\s*(?:mi|miles?)\b/i.test(val)) {
      setVenueResults([]); setTourResults([]); setSeriesResults([]); setCitySuggestions([]);
      return;
    }
    // Immediate: city typeahead
    const lower = val.toLowerCase();
    setCitySuggestions(POPULAR_CITIES.filter(c => c.toLowerCase().includes(lower)).slice(0, 4));

    // Immediate: in-memory tours + series
    const typedMiles = userLocation ? radius : 'any';
    setTourResults(matchTours(val.trim(), 8, typedMiles));
    setSeriesResults(matchSeries(val.trim(), 8, typedMiles));

    // Debounced: venue API for live suggestions
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (val.trim().length >= 2) {
      debounceRef.current = pacedTimeout(VENUE_SEARCH, async () => {
        // Cancel any previous in-flight request to prevent stale results
        if (abortControllerRef.current) abortControllerRef.current.abort();
        abortControllerRef.current = new AbortController();
        const signal = abortControllerRef.current.signal;
        try {
          const params = new URLSearchParams({ limit: '5', offset: '0', sort: 'trust' });
          if (val.trim()) params.set('search', val.trim());
          if (userLocation?.lat && userLocation?.lng) {
            params.set('lat', userLocation.lat);
            params.set('lng', userLocation.lng);
            params.set('radius', String(radius));
          }
          const url = `/api/poker/venues?${params.toString()}`;
          let data;
          if (cachedFetch) {
            data = await cachedFetch(url);
          } else {
            const r = await fetch(url, { signal });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            data = await r.json();
          }
          if (signal.aborted) return; // [BUG FIX] Prevent stale state updates if aborted
          const venues = data?.data || data?.venues || (Array.isArray(data) ? data : []);
          setVenueResults(venues.slice(0, 5));
        } catch (err) {
          if (err?.name !== 'AbortError') console.warn('[GlobalSearch] Venue suggestion fetch failed:', err);
        }
      }, 280);
    }
  }, [onSearchChange, matchTours, matchSeries, cachedFetch, userLocation, radius]);

  // Full search on submit — supports natural language queries and popular room nicknames
  const handleSubmit = useCallback(async (e, overrideQuery, { everywhere = false, widerMiles = null } = {}) => {
    e?.preventDefault?.();
    const submittedRaw = (overrideQuery ?? localQuery).trim();
    const nicknameResolved = typeof resolveNicknameQuery === 'function'
      ? resolveNicknameQuery(submittedRaw)
      : { resolved: submittedRaw };
    const rawQuery = nicknameResolved.resolved || submittedRaw;
    if (!rawQuery && !savedSearchRef.current) return;
    if (savedSearchRef.current?.invalid) { setSearchError(true); setIsLoading(false); return; }
    inputRef.current?.blur();
    setPhase('results');
    setIsLoading(true);
    setSearchError(false);
    setMissingFilterCoverage(0);
    setVisibleResultCount(20);
    setNameMatchFallback(false);
    setWidenedFrom(null);
    setDailyResults(null);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // BUG FIX: an aborted search used to `return` from inside the try block, skipping
    // setIsLoading(false) — the skeleton loaders then spun forever (typing one more
    // character after submitting aborts the submit's controller via the input debounce).
    // The sequence guard makes sure only the newest submit ever clears the flag.
    const mySeq = ++submitSeqRef.current;
    const isCurrentSubmit = () => submitSeqRef.current === mySeq;
    setCitySuggestions([]);
    setDetailItem(null);

    // Parse for natural language intent (enriched by smartSearch corridor/day/game parser)
    const unsupported = unavailableSearchFilter(submittedRaw);
    if (unsupported) {
      setNlIntent(null);
      setVenueResults([]); setTourResults([]); setSeriesResults([]);
      setSearchError(unsupported); setIsLoading(false);
      return;
    }
    const intent = parseNaturalLanguageQuery(rawQuery);
    const smartParsed = typeof parseSmartDiscoveryQuery === 'function'
      ? parseSmartDiscoveryQuery(searchPhrase(submittedRaw))
      : null;
    if (smartParsed) {
      if (!intent.stateCode && smartParsed.stateCode) {
        intent.stateCode = smartParsed.stateCode;
        intent.isNaturalLanguage = true;
      }
      if (!intent.gameType && smartParsed.gameFamily) {
        const gf = String(smartParsed.gameFamily).toUpperCase();
        intent.gameType = gf === 'MIXED' ? 'Mixed' : gf === 'BIG_O' ? 'PLO' : gf;
        intent.isNaturalLanguage = true;
      }
      if (!intent.timeWindow && smartParsed.dayIntent) {
        const dayKey = String(smartParsed.dayIntent).toLowerCase();
        intent.timeWindow = dayKey === 'tonight'
          ? 'today'
          : dayKey === 'weekend'
            ? 'this_weekend'
            : dayKey;
        intent.isNaturalLanguage = true;
      }
      if (!intent.tournament && smartParsed.tournamentIntent) {
        intent.tournament = true;
        intent.isNaturalLanguage = true;
      }
      if (!intent.buyIn && Number.isFinite(Number(smartParsed.maxBuyin)) && Number(smartParsed.maxBuyin) > 0) {
        intent.buyIn = { minBuyIn: null, maxBuyIn: Number(smartParsed.maxBuyin) };
        intent.isNaturalLanguage = true;
      }
      if (!intent.minGuaranteed && Number.isFinite(Number(smartParsed.minGuaranteed)) && Number(smartParsed.minGuaranteed) > 0) {
        intent.minGuaranteed = Number(smartParsed.minGuaranteed);
        intent.tournament = true;
        intent.isNaturalLanguage = true;
      }
      if (smartParsed.open24h) {
        intent.open24h = true;
        intent.isNaturalLanguage = true;
      }
      if (!intent.liveOnly && smartParsed.openNow && ((!intent.tournament && !intent.category) || /\b(?:open|running) now\b/i.test(rawQuery))) {
        intent.openNow = true;
        intent.isNaturalLanguage = true;
      }
      if (smartParsed.dayIntent === 'tonight' && !intent.liveOnly && !intent.category) {
        // The daily filter uses a strict lower bound. Include a 6 PM start.
        if (intent.tournament) intent.startsAfter = 18 * 60 - 1;
        else if (!/\bopen\s+now\b/i.test(rawQuery) && smartParsed.openAfterMinutes == null) {
          intent.openNow = false;
          intent.evening = true;
        }
      }
      if (smartParsed.openAfterMinutes != null && Number.isFinite(Number(smartParsed.openAfterMinutes))) {
        if (intent.tournament && !/\bopen\s+after\b/i.test(rawQuery)) intent.startsAfter = Math.max(intent.startsAfter ?? -1, smartParsed.openAfterMinutes);
        else intent.openAfterMinutes = Number(smartParsed.openAfterMinutes);
        intent.isNaturalLanguage = true;
      }
      if (smartParsed.sortBy) {
        intent.sortBy = smartParsed.sortBy;
        intent.isNaturalLanguage = true;
      }
      if (intent.minGuaranteed || intent.open24h || intent.openNow || intent.openAfterMinutes != null || intent.startsAfter != null || intent.sortBy) {
        intent.cleanQuery = String(intent.cleanQuery ?? rawQuery)
          .replace(/(?:\b(?:at least|over|above|min(?:imum)?)\s+)?\$\d[\d,]*(?:\.\d+)?\s*[km]?\+?\s*(?:gtd|guaranteed|guarantee)\b|\b(?:gtd|guaranteed|guarantee)\s*\$\d[\d,]*(?:\.\d+)?\s*k?\+?/gi, '')
          .replace(/\bopen\s+now\b|\bopen\s+late\b|\bopen\s*24\s*(?:\/\s*7|hours?|hrs?)\b|\b24\s*\/\s*7\b|\b24\s*hours?\b/gi, '')
          .replace(/\b(?:open\s+)?after\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, '')
          .replace(/\b(?:biggest|highest|largest|top)\s+(?:gtd|guaranteed|guarantee|prizepool|prize\s+pool)s?\b|\b(?:cheapest|lowest|smallest)\s+buy[-\s]?ins?\b/gi, '')
          .replace(/\btoday\b|\btonight\b|\btomorrow\b/gi, '')
          .replace(/\s+/g, ' ')
          .trim();
      }
    }
    const saved = (
      savedSearchRef.current?.query === submittedRaw
      || savedSearchRef.current?.query === rawQuery
    ) ? savedSearchRef.current : null;
    if (saved) {
      const filters = saved.filters;
      if (filters.state || saved.location?.state) intent.stateCode = filters.state || saved.location.state;
      if (filters.game) intent.gameType = filters.game;
      if (filters.date) intent.timeWindow = filters.date === 'tonight' ? 'today' : filters.date;
      if (filters.stakes) {
        const stakes = filters.stakes.match(/^\$?(\d+(?:\.\d+)?)\/\$?(\d+(?:\.\d+)?)$/);
        if (!stakes) { setSearchError(true); setIsLoading(false); return; }
        intent.stakes = [Number(stakes[1]), Number(stakes[2])];
      }
      if ((intent.timeWindow && !timeWindowRange(intent.timeWindow)) || (intent.gameType && !['NLH', 'PLO', 'Mixed', 'cash', 'live', 'tournament'].includes(intent.gameType))) {
        setSearchError(true); setIsLoading(false); return;
      }
      if (filters.type === 'tournaments') intent.tournament = true;
      if (filters.type === 'live') {
        intent.liveOnly = true;
        if (!intent.gameType) intent.gameType = 'live';
      }
      intent.isNaturalLanguage = true;
    }
    setNlIntent(null);
    setSelectedIndex(-1);
    // A distance or "near me" narrows the player's selected area and never
    // expands it. A named state replaces it: "series in Florida" typed in
    // Chicago is a question about Florida (2026-12-30: it found nothing while
    // seven Florida series were published).
    const hasCenter = Number.isFinite(userLocation?.lat) && Number.isFinite(userLocation?.lng)
      && !!(userLocation.lat || userLocation.lng);
    const searchRadius = intent.miles == null ? (widerMiles || radius) : Math.min(Number(radius) || 150,intent.miles,150);
    if ((/\bnear\s+me\b/i.test(submittedRaw) && (!hasCenter || (intent.miles == null && !Number.isFinite(Number(radius)))))
        || (intent.miles != null && (!hasCenter || !Number.isInteger(intent.miles) || intent.miles > 150 || searchRadius < 1 || !Number.isInteger(searchRadius)))) {
      setVenueResults([]); setSeriesResults([]); setTourResults([]); setIsLoading(false);
      setSearchError('distance');
      return;
    }
    if (intent.miles != null) intent.miles = searchRadius;
    const boundToArea = /\bnear\s+me\b/i.test(submittedRaw) || intent.miles != null;
    const area = hasCenter && !everywhere && (boundToArea || !intent.stateCode) ? userLocation : null;
    // With no area there is nothing to measure from, so no catalog row may be
    // dropped for being "too far": that hid every series from a new visitor.
    const areaMiles = area ? searchRadius : 'any';
    const category = saved?.filters.type && saved.filters.type !== 'all' ? saved.filters.type : intent.category || 'all';
    const apiQuery = intent.cleanQuery ?? rawQuery;

    // Track which detected intents actually shaped the results — only those get a chip,
    // so the header never claims a filter that was never applied.
    const applied = {
      stateCode: !!intent.stateCode,
      timeWindow: false,
      gameType: false,
      stakes: false,
      buyIn: false,
      minGuaranteed: false,
      openNow: false,
      open24h: false,
      dailyWindow: false,
    };
    // Local tallies for the zero-result record (state updates are async).
    let venueCount = 0;
    let readFailed = false;
    const constrainEvents = !!(intent.stakes || intent.liveOnly || intent.buyIn || intent.minGuaranteed
      || intent.startsAfter != null || GAME_TYPE_PATTERNS[intent.gameType] || intent.gameType === 'cash'
      || intent.openNow || intent.evening || intent.open24h || intent.openAfterMinutes != null);
    const dailyOnly = intent.tournament && (constrainEvents || (intent.timeWindow && intent.timeWindow !== 'next_month'))
      && (!saved || ['all','tournaments'].includes(saved.filters.type));
    // A missing or failed room lookup cannot authorize an unrestricted daily search.
    let venueScope = new Set();

    // Build venue API URL — inject state filter if detected
    const params = new URLSearchParams({ limit: '200', offset: '0', sort: 'trust', compact: '1' });
    if (apiQuery) params.set('search', apiQuery);
    if (intent.stateCode) params.set('state', intent.stateCode);
    if (saved?.location?.city) params.set('city', saved.location.city);
    if (saved?.filters.type === 'home-games') params.set('type', 'home_game');
    // The venues API supports tournaments=true — honour a "tournaments" intent server-side
    if (intent.tournament) { params.set('tournaments', 'true'); applied.tournament = true; if (intent.gameType === 'tournament') applied.gameType = true; }
    if (area) {
      params.set('lat', area.lat);
      params.set('lng', area.lng);
      params.set('radius', String(searchRadius));
    }
    const venueUrl = `/api/poker/venues?${params.toString()}`;

    // Cancel any previous in-flight request to prevent stale results
    if (abortControllerRef.current) abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    if (category === 'series' || category === 'tours') {
      // These catalogs are in memory and scope their own rows by host location.
      setVenueResults([]);
    } else try {
      let data;
      if (cachedFetch) {
        data = await cachedFetch(venueUrl);
      } else {
        const r = await fetch(venueUrl, { signal });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        data = await r.json();
      }
      if (signal.aborted || !isCurrentSubmit()) {
        // Stale response — drop the results, but never strand the loading flag.
        if (isCurrentSubmit()) setIsLoading(false);
        return;
      }
      const readVenuePage = async url => {
        if (cachedFetch) return cachedFetch(url);
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      };
      let venues = await collectSearchVenuePages(data, venueUrl, readVenuePage, () => isCurrentSubmit() && !signal.aborted);
      if (!venues || !isCurrentSubmit()) return;
      if (!venues.length && apiQuery.trim().length >= 3) {
        const fallbackParams = new URLSearchParams(params);
        fallbackParams.delete('search');
        const fallbackUrl = `/api/poker/venues?${fallbackParams.toString()}`;
        const fallback = await collectSearchVenuePages(await readVenuePage(fallbackUrl), fallbackUrl, readVenuePage, () => isCurrentSubmit() && !signal.aborted);
        if (!fallback || !isCurrentSubmit() || signal.aborted) return;
        venues = fallback.map((venue, index) => ({ venue, index, score: venueNameMatchScore(apiQuery, venue) }))
          .filter(result => Number.isFinite(result.score))
          .sort((a, b) => a.score - b.score || a.index - b.index).map(result => result.venue);
        setNameMatchFallback(venues.length > 0);
      }
      // Cash games: the live-tables catalog says which rooms list the game
      // and stakes asked for (and, where a feed reports it, how many tables
      // run). A room matches on its published stakes/games OR on a current
      // catalog row. Rooms with a current catalog row for the game and stakes
      // asked for are listed first ("2/5 NL tonight"), each labelled with what
      // the feed says; a published-stakes-only room stays, unlabelled.
      const wantsCash = !intent.tournament && (!!intent.stakes || intent.gameType === 'cash' || intent.gameType === 'live' || !!GAME_TYPE_PATTERNS[intent.gameType]);
      let liveIndex = null;
      if (wantsCash) {
        try {
          const livePayload = await readVenuePage('/api/poker/live-tables');
          if (!isCurrentSubmit() || signal.aborted) return;
          liveIndex = buildLiveCashGameIndex(livePayload);
        } catch (liveError) {
          if (liveError?.name === 'AbortError') throw liveError;
          liveIndex = null;
        }
      }
      const cashGameType = GAME_TYPE_PATTERNS[intent.gameType] ? intent.gameType : null;
      const evidenceFor = (venue) => {
        if (!liveIndex) return [];
        const entry = findLiveCashGameEntry(venue, liveIndex);
        return entry && entry.is_stale !== true ? matchingCashGames(entry, { stakes: intent.stakes, gameType: cashGameType, liveOnly: intent.liveOnly }) : [];
      };
      // Missing catalogue fields are not confirmed game/stakes matches. Surface
      // that coverage gap separately instead of silently removing the filter.
      let list = venues;
      const needsGames = intent.gameType === 'cash' || intent.gameType === 'live' || !!GAME_TYPE_PATTERNS[intent.gameType];
      if (wantsCash) {
        list = list.map((v) => {
          const games = evidenceFor(v);
          return games.length ? { ...v, _cashEvidence: cashGameEvidenceLabel(games) } : v;
        });
      }
      setMissingFilterCoverage(list.filter(v => !v._cashEvidence && (
        (needsGames && (!Array.isArray(v.games_offered) || !v.games_offered.length))
        || (intent.stakes && (!Array.isArray(v.stakes_cash) || !v.stakes_cash.length))
      )).length);
      if (intent.liveOnly) list = list.filter(v => v._cashEvidence);
      if (intent.gameType === 'cash' || intent.gameType === 'live') {
        list = list.filter(v => v._cashEvidence || (Array.isArray(v.games_offered) && v.games_offered.length > 0));
        applied.gameType = true;
      }
      if (GAME_TYPE_PATTERNS[intent.gameType] && !intent.tournament) {
        list = list.filter(v => v._cashEvidence || venueMatchesGameType(v, intent.gameType));
        applied.gameType = true;
      }
      if (intent.stakes) {
        list = list.filter(v => v._cashEvidence || venueMatchesStakes(v, intent.stakes));
        applied.stakes = true;
      }
      if (intent.open24h) {
        list = list.filter((v) => {
          const st = getVenueOpenStatus(v);
          return st.is24Hours || st.state === 'open_24h';
        });
        applied.open24h = true;
      } else if (intent.openAfterMinutes != null) {
        list = list.filter((v) => isVenueOpenAtMinutes(v, intent.openAfterMinutes));
        applied.openAfterMinutes = true;
      } else if (intent.evening) {
        const now = new Date();
        list = list.filter((v) => openThisEvening(v, now));
        applied.evening = true;
      } else if (intent.openNow) {
        list = list.filter((v) => {
          const st = getVenueOpenStatus(v);
          return st.state === 'open' || st.state === 'open_24h' || st.state === 'closing_soon';
        });
        applied.openNow = true;
      }
      if (wantsCash) list = [...list.filter(v => v._cashEvidence), ...list.filter(v => !v._cashEvidence)];
      venueScope = new Set(list.filter(v => v.id != null).map(v => String(v.id)));
      setVenueResults(dailyOnly ? [] : list);
      venueCount = dailyOnly ? 0 : list.length;
    } catch (err) {
      if (!isCurrentSubmit()) return;
      if (err?.name !== 'AbortError') {
        console.warn('[GlobalSearch] Venue search failed:', err);
        readFailed = true;
        setVenueResults([]);
        setSearchError(true);
      } else {
        // Aborted mid-flight — same rule as above: clear the spinner, keep the results.
        if (isCurrentSubmit()) setIsLoading(false);
        return;
      }
    }

    const catalogRead = constrainEvents || category === 'venues' || category === 'home-games' || await loadCatalog();

    if (!isCurrentSubmit()) return;

    // For tours/series, filter-only queries are not literal event names.
    const range = timeWindowRange(intent.timeWindow);
    const keyword = apiQuery || '';
    let matchedSeries = constrainEvents ? [] : matchSeries(keyword, Infinity, areaMiles);
    if (intent.stateCode) matchedSeries = matchedSeries.filter(s => s.state === intent.stateCode);
    if (range) {
      matchedSeries = matchedSeries.filter(s => overlapsWindow(s, range));
      applied.timeWindow = !constrainEvents;
    }

    if (saved?.location?.city) matchedSeries = matchedSeries.filter((item) => String(item.city || '').toLowerCase() === saved.location.city.toLowerCase());
    const matchedTours = !constrainEvents && ['all', 'tours'].includes(category) ? matchTours(keyword, Infinity, areaMiles).filter(t => tourMatchesDiscoveryFilters(t, intent.stateCode, range) && (!saved?.location?.city || String(t.city || '').toLowerCase() === saved.location.city.toLowerCase())) : [];
    setTourResults(matchedTours);
    setSeriesResults(['all', 'series', 'tournaments'].includes(category) ? matchedSeries : []);
    // Scope each date to the room IDs returned for the same query, including
    // state, city, radius and venue filters. Empty scope stays empty.
    let dailyCount = 0;
    const wantsDaily = (intent.tournament || !!intent.buyIn || !!intent.minGuaranteed) && ['all', 'tournaments'].includes(category);
    if (wantsDaily) {
      const dates = datesForTimeWindow(intent.timeWindow || 'today', viewerTodayIso());
      if (dates.length && venueScope.size) {
        try {
          const readDaily = async (date) => {
            const qs = new URLSearchParams({ exact_date: date, limit: '999', compact: '1' });
            if (area) {
              qs.set('lat', area.lat);
              qs.set('lng', area.lng);
              qs.set('radius', searchRadius);
            }
            if (intent.stateCode) qs.set('state', intent.stateCode);
            if (intent.buyIn?.minBuyIn != null) qs.set('minBuyin', String(intent.buyIn.minBuyIn));
            if (intent.buyIn?.maxBuyIn != null) qs.set('maxBuyin', String(intent.buyIn.maxBuyIn));
            if (intent.minGuaranteed != null) qs.set('minGuaranteed', String(intent.minGuaranteed));
            const url = `/api/poker/daily-tournaments?${qs}`;
            if (cachedFetch) return cachedFetch(url);
            const response = await fetch(url, { signal });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
          };
          const payloads = await Promise.all(dates.map(readDaily));
          if (!isCurrentSubmit()) return;
          if (payloads.some(payload => !payload || payload.success === false)) throw new Error('Daily schedule unavailable');
          const rows = payloads.flatMap((payload, i) => flattenDailyTournamentPayload(payload)
            .filter(row => row?.event_date === dates[i]));
          const daily = filterDailyTournamentRows(rows, {
            matched: intent.buyIn?.matched,
            dates,
            afterMinutes: intent.startsAfter,
            minBuyIn: intent.buyIn?.minBuyIn ?? null,
            maxBuyIn: intent.buyIn?.maxBuyIn ?? null,
            minGuaranteed: intent.minGuaranteed ?? null,
            gameType: GAME_TYPE_PATTERNS[intent.gameType] ? intent.gameType : null,
            venueIds: venueScope,
          });
          if (intent.sortBy === 'guaranteed_desc') {
            daily.matches = [...daily.matches].sort((a, b) => (Number(b.guaranteed) || 0) - (Number(a.guaranteed) || 0));
            applied.sortBy = true;
          } else if (intent.sortBy === 'buyin_asc') {
            daily.matches = [...daily.matches].sort((a, b) => (Number(a.buy_in) || 999999) - (Number(b.buy_in) || 999999));
            applied.sortBy = true;
          }
          setDailyResults({ ...daily, dates });
          dailyCount = daily.matches.length;
          applied.dailyWindow = true;
          if (intent.buyIn) applied.buyIn = true;
          if (intent.minGuaranteed) applied.minGuaranteed = true;
          if (GAME_TYPE_PATTERNS[intent.gameType]) applied.gameType = true;
        } catch (dailyError) {
          if (!isCurrentSubmit()) return;
          readFailed = true;
          if (dailyError?.name !== 'AbortError') setDailyResults({ matches: [], unknown: 0, dates, error: true });
        }
      }
    }

    const seriesCount = ['all', 'series', 'tournaments'].includes(category) ? matchedSeries.length : 0;
    // A room, tour or city the player named can be outside their area. Look
    // everywhere before answering "No Results Found", and say that we did.
    if (area && !boundToArea && !saved && !readFailed && catalogRead && apiQuery.trim()
        && venueCount + seriesCount + matchedTours.length + dailyCount === 0) {
      await handleSubmit(null, submittedRaw, { everywhere: true });
      return;
    }
    // "tournaments tonight under 100" names no place to look elsewhere for, so look
    // further out before saying there is nothing, and say how far.
    const furthest = 150;
    if (area && !widerMiles && intent.miles == null && !saved && !readFailed && catalogRead && Number(radius) < furthest
        && venueCount + seriesCount + matchedTours.length + dailyCount === 0) {
      await handleSubmit(null, submittedRaw, { widerMiles: furthest });
      return;
    }
    // An unread list is not an empty one: offer Try Again, and record no gap.
    if (!catalogRead && venueCount + seriesCount + matchedTours.length + dailyCount === 0) {
      setSearchError(true); setIsLoading(false);
      return;
    }
    if ((everywhere || widerMiles) && venueCount + seriesCount + matchedTours.length + dailyCount > 0) { setWidenedFrom(Number(radius) || null); setWidenedTo(widerMiles); }
    setNlIntent(intent.isNaturalLanguage && (intent.category || intent.miles != null || applied.stateCode || applied.timeWindow || applied.gameType || applied.stakes || applied.buyIn || applied.minGuaranteed || applied.evening || applied.openNow || applied.open24h || applied.openAfterMinutes || applied.sortBy || applied.dailyWindow)
      ? { ...intent, applied }
      : null);
    if (isCurrentSubmit()) setIsLoading(false);

    // A search that found nothing is coverage demand: record it with a coarse
    // place only (named state, or the page's "City, ST" label).
    const tourCount = matchedTours.length;
    const totalMatches = venueCount + seriesCount + tourCount + dailyCount;
    if (totalMatches === 0) {
      setLastNoResultKind(intent.tournament ? 'tournament' : 'cash');
      const place = splitPlaceLabel(locationLabel);
      recordSearchGap({
        surface: 'global-search',
        query: rawQuery,
        filters: {
          type: category !== 'all' ? category : (intent.tournament ? 'tournaments' : ''),
          game: intent.gameType || '',
          stakes: intent.stakes ? intent.stakes.join('/') : '',
          date: intent.timeWindow || '',
          minBuyIn: intent.buyIn?.minBuyIn ?? '',
          maxBuyIn: intent.buyIn?.maxBuyIn ?? '',
        },
        city: intent.stateCode && intent.stateCode !== place.state ? (saved?.location?.city || '') : (saved?.location?.city || place.city),
        state: intent.stateCode || saved?.location?.state || place.state,
      });
    }

    // Fire anonymized search analytics telemetry (server scrubs any PII).
    // An empty search was already counted by recordSearchGap above. The
    // telemetry route writes 'zero_results' to the same demand table, so this
    // event only logs the search and its result count.
    if (rawQuery && typeof fetch === 'function') {
      fetch('/api/poker/search-telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_type: 'search_executed',
          surface: 'global-search',
          query_bucket: rawQuery.slice(0, 64),
          state_code: intent.stateCode || null,
          result_count: totalMatches,
          device: pnmDevice(),
        }),
      }).catch(() => {});
    }

    // Save to recents
    if (!rawQuery) return;
    const normalized = rawQuery.toLowerCase();
    const next = [normalized, ...recentSearches.filter(q => q !== normalized)].slice(0, 5);
    setRecentSearches(next);
    try {
      localStorage.setItem('pnm_recent_searches' + recentScope, JSON.stringify(next));
      window.dispatchEvent(new Event('pnm_recent_searches_updated'));
    } catch { /* Private browsing can restrict storage. Keep this session's list. */ }

  }, [localQuery, cachedFetch, matchTours, matchSeries, loadCatalog, userLocation, locationLabel, radius, recentScope, recentSearches]);

  const handleSuggestionClick = useCallback((s) => {
    setLocalQuery(s); onSearchChange?.(s); handleSubmit(null, s);
  }, [onSearchChange, handleSubmit]);

  const handleHistoryClick = useCallback((q) => {
    setLocalQuery(q); onSearchChange?.(q); handleSubmit(null, q); onHistorySelect?.(q);
  }, [onSearchChange, handleSubmit, onHistorySelect]);

  const openDetail = useCallback((item, type, opener) => {
    // A search-result map can be fullscreen. Close that nested surface before
    // mounting the detail layer so the detail dialog is never trapped behind
    // the map's fixed stacking context and only one focus trap owns the page.
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
    }
    // Remember what opened the detail (the result button, or the input for an
    // arrowed-to row) before the surface under it goes inert.
    detailReturnFocusRef.current = opener
      || (typeof document !== 'undefined' ? document.activeElement : null);
    setDetailItem({ item, type });
  }, []);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [phase]);

  // Closing the nested detail returns focus to the result that opened it.
  // useAccessibleDialog restores the aria-hidden value it recorded when the
  // detail mounted, which was the surface's own hidden state, so the surface
  // is re-exposed here as well: it must not stay hidden from assistive tech.
  useEffect(() => {
    if (detailItem) return;
    const surface = surfaceRef.current;
    if (surface) {
      surface.removeAttribute('aria-hidden');
      surface.removeAttribute('inert');
    }
    const opener = detailReturnFocusRef.current;
    detailReturnFocusRef.current = null;
    if (opener && opener.isConnected && dialogRef.current?.contains(opener) && typeof opener.focus === 'function') {
      opener.focus();
    }
  }, [detailItem]);

  const getSelectableItems = useCallback(() => {
    if (phase === 'results') return [];
    if (!localQuery.trim()) return recentSearches.map(r => ({ type: 'recent', data: r }));
    return [
      ...citySuggestions.map(c => ({ type: 'city', data: c })),
      ...venueResults.map(v => ({ type: 'venue', data: v })),
      ...tourResults.map(t => ({ type: 'tour', data: t })),
      ...seriesResults.map(s => ({ type: 'series', data: s }))
    ];
  }, [phase, localQuery, recentSearches, citySuggestions, venueResults, tourResults, seriesResults]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape' && localQuery.length > 0 && !detailItem) {
      e.preventDefault();
      e.stopPropagation();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      ++submitSeqRef.current;
      savedSearchRef.current = null;
      setLocalQuery('');
      onSearchChange?.('');
      setPhase('input');
      setVenueResults([]);
      setTourResults([]);
      setSeriesResults([]);
      setDailyResults(null);
      setCitySuggestions([]);
      setSelectedIndex(-1);
      setNlIntent(null);
      setSearchError(false);
      setNameMatchFallback(false);
      setIsLoading(false);
      return;
    }

    const items = getSelectableItems();
    if (items.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < items.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : items.length - 1));
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0 && selectedIndex < items.length && phase === 'input') {
        e.preventDefault();
        const item = items[selectedIndex];
        if (item.type === 'recent' || item.type === 'city') {
          handleSuggestionClick(item.data);
        } else {
          openDetail(item.data, item.type);
        }
      }
    }
  }, [localQuery, detailItem, onSearchChange, getSelectableItems, selectedIndex, phase, handleSuggestionClick, openDetail]);

  // Suggestion lists refresh asynchronously (debounced venue fetch, in-memory rematch) —
  // drop the highlight so Enter can never activate an item the user never arrowed to.
  useEffect(() => {
    setSelectedIndex(-1);
  }, [citySuggestions, venueResults, tourResults, seriesResults, recentSearches]);

  // Index offsets must mirror getSelectableItems() ordering: cities, venues, tours, series
  const cityOffset = 0;
  const venueOffset = citySuggestions.length;
  const tourOffset = venueOffset + venueResults.length;
  const seriesOffset = tourOffset + tourResults.length;

  const dailyMatches = dailyResults?.matches || [];
  const totalResults = venueResults.length + tourResults.length + seriesResults.length + dailyMatches.length;
  const hasResults = totalResults > 0;

  useEffect(() => {
    if (phase === 'results' && selectedIndex >= visibleResultCount) setVisibleResultCount(selectedIndex + 1);
  }, [phase, selectedIndex, visibleResultCount]);

  // UX FIX: this panel used to render TWO sections both headed "Recent Searches" — the local
  // `pnm_recent_searches` list and the account-backed `searchHistory` prop — with overlapping
  // entries, and only the first was keyboard-selectable. The account list is now deduped
  // against the local one and labelled for what it is.
  const accountHistory = useMemo(() => {
    const seen = new Set((recentSearches || []).map(r => String(r).toLowerCase().trim()));
    const out = [];
    (searchHistory || []).forEach(item => {
      const q = (item && item.search_query) || item;
      if (!q || typeof q !== 'string') return;
      const key = q.toLowerCase().trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(item);
    });
    return out.slice(0, 8);
  }, [searchHistory, recentSearches]);

  // A11Y: id of the row the arrow keys currently point at (recents / cities are the rows
  // that carry ids — the richer result cards keep their visual selected state).
  const activeDescendantId = (() => {
    if (selectedIndex < 0 || phase !== 'input') return undefined;
    if (!localQuery.trim()) return selectedIndex < recentSearches.length ? `gso-opt-${selectedIndex}` : undefined;
    return selectedIndex < citySuggestions.length ? `gso-opt-${selectedIndex}` : undefined;
  })();

  if (!isOpen) return null;

  // Only intents that were actually applied are printed.
  const appliedIntentLabels = nlIntent
    ? [
      nlIntent.category === 'series' && 'Poker Series',
      nlIntent.category === 'tours' && 'Poker Tours',
      nlIntent.miles != null && ('Within ' + nlIntent.miles + ' Mi'),
      nlIntent.applied?.gameType && (GAME_TYPE_LABELS[nlIntent.gameType] || nlIntent.gameType),
      nlIntent.applied?.tournament && nlIntent.gameType !== 'tournament' && 'Tournament Venues',
      nlIntent.applied?.timeWindow && `Series Dates: ${TIME_WINDOW_LABELS[nlIntent.timeWindow] || nlIntent.timeWindow}`,
      nlIntent.applied?.dailyWindow && `Daily Tournaments: ${TIME_WINDOW_LABELS[nlIntent.timeWindow || 'today'] || 'Today'}`,
      nlIntent.startsAfter != null && nlIntent.applied?.dailyWindow && (nlIntent.startsAfter === 18 * 60 - 1 ? 'Starts At 6 PM Or Later' : 'Starts After ' + (Math.floor(nlIntent.startsAfter / 60) % 12 || 12) + ':' + String(nlIntent.startsAfter % 60).padStart(2, '0') + (nlIntent.startsAfter < 720 ? ' AM' : ' PM')),
      nlIntent.applied?.buyIn && buyInLabel(nlIntent.buyIn),
      nlIntent.applied?.minGuaranteed && `$${Number(nlIntent.minGuaranteed).toLocaleString('en-US')}+ GTD`,
      nlIntent.applied?.open24h && 'Open 24/7',
      nlIntent.applied?.evening && 'Room Hours Overlap 6 PM To Midnight',
      nlIntent.applied?.openNow && 'Open Now',
      nlIntent.applied?.stakes && `$${nlIntent.stakes[0]}/$${nlIntent.stakes[1]} Published Stakes`,
      nlIntent.applied?.stateCode && `In ${nlIntent.stateCode}`,
    ].filter(Boolean)
    : [];
  const venueWord = venueResults.length === 1 ? 'Venue' : 'Venues';

  return (
    <>
      <style>{`
        @keyframes gso-in {
          from { opacity: 0; transform: translateY(-12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes gso-modal-in {
          from { opacity: 0; transform: translateY(30px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* ───── OVERLAY SHELL ───── */}
      <div
        ref={dialogRef}
        className="gso-console-overlay"
        style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', flexDirection: 'column', fontFamily: 'Inter,system-ui,-apple-system,sans-serif', animation: 'gso-in 0.22s ease', overflow: 'hidden' }}
        role="dialog" aria-modal="true" aria-label="Search Poker Venues, Tours, and Series"
      >

        <div
          ref={surfaceRef}
          className="gso-search-surface"
          aria-hidden={detailItem ? 'true' : undefined}
          inert={detailItem ? '' : undefined}
        >

        {/* ───── HEADER ───── */}
        {/* Header sits below the status bar so the close control is reachable on a phone (mobile phase 0b).
            On a phone the Search plate wraps onto its own row in normal flow. It
            used to be absolutely positioned 52px under the header: at 390px that
            put it below the bottom of the viewport, and on wider phones over the
            first suggestion. */}
        <div className="gso-console-header" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
          <button type="button" className="gso-back sp-icon-btn" onClick={onClose} aria-label="Close" style={{ '--sp-btn-size': '44px' }}>
            <span className="gso-back__label">Close</span>
          </button>

          <form className="gso-console-form" onSubmit={handleSubmit}>
            <div className="gso-console-search-well">
              <PokerNearMeConsoleIcon name="search" className="gso-console-search-icon" />
              <input
                ref={inputRef} type="text" value={localQuery} onChange={handleInputChange} onKeyDown={handleKeyDown}
                placeholder="Search Venues, Tours, Series"
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                role="combobox" aria-expanded={phase === 'input'} aria-autocomplete="list"
                aria-controls="gso-suggestions" aria-activedescendant={activeDescendantId}
                aria-label="Search City, Venue, Tour, Series, Or Tournament"
                enterKeyHint="search"
                className="gso-console-input"
              />
              {localQuery && (
                <button type="button" className="gso-clear"
                  onClick={() => { setLocalQuery(''); onSearchChange?.(''); setPhase('input'); setVenueResults([]); setTourResults([]); setSeriesResults([]); setDailyResults(null); setCitySuggestions([]); setSearchError(false); inputRef.current?.focus(); }}
                  aria-label="Clear"><PokerNearMeConsoleIcon name="close" /></button>
              )}
            </div>
          </form>

          {/* Always present so the header never jumps on the first keystroke;
              an empty query leaves it disabled on the steel plate. */}
          <button type="button" className="gso-console-submit" onClick={handleSubmit} disabled={!localQuery.trim() && !savedSearchRef.current}>
            <span className="gso-console-submit__label">Search</span>
          </button>
        </div>

        {/* ───── SCROLLABLE BODY ───── */}
        <div ref={bodyRef} className="gso-console-body">

          {/* INPUT phase — suggestions */}
          {phase === 'input' && (
            <div id="gso-suggestions" className="gso-console-list">

              {/* One-tap quick discovery chips */}
              {!localQuery.trim() && (
                <div className="gso-section" data-testid="gso-quick-filter-chips">
                  <SectionHeader icon="search" label="Quick Filters" count={6} />
                  <div className="gso-well-list" role="listbox" aria-label="Quick Filters">
                    {[
                      'PLO Cash Games',
                      'Tournaments Under $150',
                      'Daily Tournaments Today',
                      'Las Vegas',
                      'Texas Poker Rooms',
                      'Florida Poker Rooms',
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="gso-city-btn"
                        onClick={() => handleSuggestionClick(chip)}
                      >
                        <span className="gso-well-row__text">{chip}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent searches */}
              {!localQuery.trim() && recentSearches.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="search" label="Recent Searches" count={recentSearches.length} />
                  <div className="gso-well-list" role="listbox" aria-label="Recent Searches">
                    {recentSearches.map((rec, i) => (
                      <button key={`${rec}-${i}`} id={`gso-opt-${i}`} role="option" aria-selected={selectedIndex === i}
                        type="button"
                        className={selectedIndex === i ? 'gso-city-btn is-selected' : 'gso-city-btn'} onClick={() => handleHistoryClick(rec)}>
                        <span className="gso-well-row__text">{formatStoredQuery(rec)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* City suggestions */}
              {localQuery.trim().length > 0 && citySuggestions.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="location" label="Cities" count={citySuggestions.length} />
                  <div className="gso-well-list" role="listbox" aria-label="City Suggestions">
                    {citySuggestions.map((city, ci) => (
                      <button key={city} id={`gso-opt-${cityOffset + ci}`} role="option" aria-selected={selectedIndex === cityOffset + ci}
                        type="button"
                        className={selectedIndex === cityOffset + ci ? 'gso-city-btn is-selected' : 'gso-city-btn'} onClick={() => handleSuggestionClick(city)}>
                        <span className="gso-well-row__text">{city}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Live venue suggestions (API-backed) */}
              {localQuery.trim().length >= 2 && venueResults.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="home" label="Venues" count={venueResults.length} />
                  <div className="gso-result-list">
                    {venueResults.map((v, vi) => <VenueResultCard key={v.id} venue={v} isSelected={selectedIndex === venueOffset + vi} onClick={(venue, e) => openDetail(venue, 'venue', e?.currentTarget)} />)}
                  </div>
                </div>
              )}

              {/* Live tour suggestions */}
              {tourResults.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="trophy" label="Tours" count={tourResults.length} />
                  <div className="gso-result-list">
                    {tourResults.map((t, ti) => <TourResultCard key={t.id || t.tour_code} tour={t} isSelected={selectedIndex === tourOffset + ti} onClick={(tour, e) => openDetail(tour, 'tour', e?.currentTarget)} />)}
                  </div>
                </div>
              )}

              {/* Live series suggestions */}
              {seriesResults.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="calendar" label="Series" count={seriesResults.length} />
                  <div className="gso-result-list">
                    {seriesResults.map((s, sei) => <SeriesResultCard key={s.id || s.name} series={s} isSelected={selectedIndex === seriesOffset + sei} onClick={(series, e) => openDetail(series, 'series', e?.currentTarget)} />)}
                  </div>
                </div>
              )}

              {/* Account-backed history (deduped against the local recents above) */}
              {accountHistory.length > 0 && !localQuery && (
                <div className="gso-section">
                  <SectionHeader icon="saved" label="Saved To Your Account" />
                  <div className="gso-well-list">
                    {accountHistory.map((item, i) => (
                      <button key={item.id || i} type="button" className="gso-hist-btn" onClick={() => handleHistoryClick(item.search_query || item)}>
                        <span className="gso-well-row__text">{formatStoredQuery(item.search_query || item)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Empty state */}
              {!localQuery && accountHistory.length === 0 && recentSearches.length === 0 && (
                <div className="gso-empty">
                  <PokerNearMeConsoleIcon name="search" className="gso-empty__icon" />
                  <p className="gso-empty__title">Search Anything</p>
                  <p className="gso-empty__copy">City, State, Venue, Casino, Tournament, Series, Or Tour Name</p>
                </div>
              )}
            </div>
          )}

          {/* RESULTS phase — full list below the map */}
          {phase === 'results' && (
            <div className="gso-console-list">

              {/* Matching locations are the primary result canvas; lists follow. */}
              {phase === 'results' && !isLoading && venueResults.length > 0 && (
                <div className="pnm-global-search-map gso-map">
                  <VenueMap
                    // WIRING FIX: `disableClustering` is only read inside VenueMap's
                    // initialise-map effect (deps: [mapReady]), so the value in force on the
                    // FIRST search governed every later one — a 200-result search kept the
                    // unclustered layer. Keying on the mode remounts the map when it flips.
                    key={venueResults.length < 20 ? 'gso-map-nocluster' : 'gso-map-cluster'}
                    venues={venueResults}
                    // GAP FIX: the overlay reads GPS from localStorage and already sends it to
                    // the venue API — passing null here suppressed the "you are here" pin AND
                    // VenueMap's distance map, so no result popup could show its distance.
                    userLocation={userLocation}
                    mapEyebrow="Search Result Map"
                    mapTitle={nameMatchFallback ? 'Closest Published Name Matches' : missingFilterCoverage > 0 ? 'Published Matches, Coverage Incomplete' : 'Matching Poker Rooms'}
                    mapDetail={`${venueResults.length} ${venueResults.length === 1 ? 'Location' : 'Locations'} From This Search`}
                    onVenueClick={v => openDetail(v, 'venue')}
                    onOpenIframeModal={(url, title) => {
                      const match = url.match(/\/hub\/venues\/([^?#]+)/);
                      if (match) {
                        const found = venueResults.find(v => String(v.id) === match[1]);
                        if (found) { openDetail(found, 'venue'); return; }
                      }
                      const found = venueResults.find(v => v.name === title);
                      if (found) openDetail(found, 'venue');
                    }}
                    fullHeight={false}
                    hideLegend={true}
                    disableClustering={venueResults.length < 20}
                  />
                  <p className="gso-map__hint">{venueResults.length} {venueWord}. Tap A Pin For Details.</p>
                </div>
              )}


              {!isLoading && !searchError && nameMatchFallback && (
                <p className="gso-empty__copy" role="status">Closest Published Venue And City Name Matches. Confirm The Venue Before Planning Your Visit.</p>
              )}

              {!isLoading && !searchError && widenedFrom && hasResults && (
                <p className="gso-empty__copy" role="status" data-testid="gso-widened">Nothing Matched Within {widenedFrom} Miles. {widenedTo ? `Showing Matches Within ${widenedTo} Miles.` : 'Showing Matches Everywhere.'}</p>
              )}

              {isLoading && <SearchSkeletons />}

              {/* A failed venue request is not an empty directory: say so, and
                  offer the same search again instead of "No Results Found". */}
              {!isLoading && searchError && (
                <div className="gso-empty gso-empty--error" role="alert">
                  <PokerNearMeConsoleIcon name="alert" className="gso-empty__icon" />
                  <p className="gso-empty__title">{searchError === 'distance' ? 'Choose An Area And Use Whole Miles From 1 To 150'
                    : searchError === 'travel' ? 'Drive Time Unavailable'
                    : searchError === 'registration' ? 'Registration Status Unavailable'
                    : 'Venue Search Unavailable'}</p>
                  <p className="gso-empty__copy">
                    {searchError === 'travel' ? 'Search by distance instead, such as “Tournaments within 30 miles”. Check registration with the venue.'
                      : searchError === 'registration' ? 'Search by start time, such as “Tournaments after 6 PM”. Confirm registration with the venue.'
                      : searchError === 'distance' ? 'Set a ZIP code or map pin, then search within your selected area.'
                      : hasResults
                      ? 'Venues Could Not Be Loaded. The Tours And Series Below Still Match.'
                      : 'The Venue Directory Could Not Be Reached. Check Your Connection And Try Again.'}
                  </p>
                  {typeof searchError === 'string' ? (
                    <button type="button" className="gso-retry" onClick={() => { inputRef.current?.focus(); inputRef.current?.select(); }}>
                      <span className="gso-retry__label">Edit Search</span>
                    </button>
                  ) : (
                    <button type="button" className="gso-retry" onClick={() => handleSubmit(null, localQuery)}>
                      <span className="gso-retry__label">Try Again</span>
                    </button>
                  )}
                </div>
              )}

              {!isLoading && !searchError && !hasResults && (
                <div className="gso-empty" role="status" aria-live="polite">
                  <PokerNearMeConsoleIcon name="search" className="gso-empty__icon" />
                  <p className="gso-empty__title">No Results Found</p>
                  <p className="gso-empty__copy">Try A Different City, Venue Name, Or Tour. We Log Searches That Find Nothing So We Know Where To Add Coverage.</p>
                  {(() => {
                    const didYouMean = suggestDidYouMean(localQuery, POPULAR_CITIES, 3);
                    if (!didYouMean.length) return null;
                    return (
                      <div className="gso-did-you-mean" data-testid="gso-did-you-mean">
                        <span className="gso-did-you-mean__label">Did You Mean:</span>
                        {didYouMean.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            className="gso-did-you-mean__chip"
                            onClick={() => handleSubmit(null, suggestion)}
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  <DiscoveryNextSteps kind={lastNoResultKind} context="empty" />
                </div>
              )}

              {!isLoading && !searchError && missingFilterCoverage > 0 && (
                <div className="gso-empty" role="status" aria-live="polite">
                  <p className="gso-empty__title">Incomplete Game Coverage</p>
                  <p className="gso-empty__copy">{missingFilterCoverage} Venues Have Missing Game Or Stakes Information. Unknown Listings Are Not Confirmed Matches. Availability Is Not A Live Table Count.</p>
                </div>
              )}

              {!isLoading && hasResults && (
                <div className="gso-summary" role="status" aria-live="polite">
                  <p className="gso-summary__line">
                    <span className="gso-summary__count">{totalResults} {totalResults === 1 ? 'Result' : 'Results'}</span>
                    {' For '}
                    <span className="gso-summary__query">{`"${localQuery}"`}</span>
                  </p>
                  {appliedIntentLabels.length > 0 ? (
                    <p className="gso-summary__scope">
                      <span>Smart Search</span>
                      {appliedIntentLabels.map(label => <span key={label} className="gso-summary__intent">{label}</span>)}
                    </p>
                  ) : (
                    <p className="gso-summary__scope"><span>Global Search</span></p>
                  )}
                </div>
              )}
              {phase === 'results' && !isLoading && !searchError && (localQuery.trim() || savedSearchRef.current?.query === localQuery.trim()) && <SavePlayerPlan
                kind="search" context="global-search" defaultName="My Poker Search"
                document={savedSearchRef.current?.query === localQuery.trim() ? savedSearchRef.current : { schemaVersion: 1, query: localQuery.trim(), filters: {
                  state: nlIntent?.stateCode || '', game: nlIntent?.gameType || '',
                  stakes: nlIntent?.stakes?.join('/') || '', date: nlIntent?.timeWindow || '', type: nlIntent?.category || 'all',
                }, location: savedSearchRef.current?.query === localQuery.trim() ? savedSearchRef.current.location : null }}
              />}
              {phase === 'results' && !isLoading && !searchError && savedSearchRef.current?.query === localQuery.trim() && <p className="gso-summary__scope" data-player-planning="search-scope">
                Saved Search Filters: {Object.values(savedSearchRef.current.filters).filter(Boolean).join(' / ')}. Location: {[savedSearchRef.current.location?.city, savedSearchRef.current.location?.state].filter(Boolean).join(', ') || 'Not Saved'}.
              </p>}

              {/* Venues */}
              {!isLoading && venueResults.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="home" label="Venues" count={venueResults.length} />
                  <div className="gso-result-list">
                    {venueResults.slice(0, phase === 'results' ? visibleResultCount : 5).map(v => <VenueResultCard key={v.id} venue={v} onClick={(venue, e) => openDetail(venue, 'venue', e?.currentTarget)} />)}
                  </div>
                </div>
              )}

              {/* Daily tournaments matched by date, buy-in and game */}
              {!isLoading && dailyResults && (dailyMatches.length > 0 || dailyResults.unknown > 0 || dailyResults.error) && (
                <div className="gso-section" data-pnm-daily-results={dailyMatches.length}>
                  <SectionHeader icon="calendar" label="Daily Tournaments" count={dailyMatches.length} />
                  {dailyResults.error && <p className="gso-empty__copy" role="alert">Daily Tournaments Could Not Be Loaded. Try Again.</p>}
                  {dailyResults.unknown > 0 && (
                    <p className="gso-empty__copy" role="status">{dailyResults.unknown} {dailyResults.unknown === 1 ? 'Tournament Has' : 'Tournaments Have'} Incomplete Published Details And {dailyResults.unknown === 1 ? 'Is' : 'Are'} Not Counted As A Match.</p>
                  )}
                  <ul className="gso-result-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {dailyMatches.slice(0, phase === 'results' ? visibleResultCount : 8).map((t) => (
                      <li key={t.id ? String(t.id) + '-' + t.event_date : `${t.venue_id}-${t.event_date}-${t.start_time}-${t.tournament_name}`}>
                        <PokerNearMePanelShell as="div" className="gso-result" bodyClassName="gso-result__body">
                          <button type="button" className="gso-result-card" onClick={() => {
                            onClose?.();
                            router.push('/hub/venues/' + encodeURIComponent(String(t.venue_id)));
                          }}>
                            <span className="gso-result__copy">
                              <span className="gso-result__name">{t.tournament_name || 'Tournament'}</span>
                              <span className="gso-result__meta">
                                <span className="gso-result__kind pnc-ink--blue">{formatMoney(t.buy_in) || 'Buy-In Not Published'}{t.guaranteed > 0 ? ` | ${formatMoney(t.guaranteed)} GTD` : ''}</span>
                                <span className="gso-result__place">{[t.event_date, t.start_time, t.venue_name, [t.city, t.state].filter(Boolean).join(', ')].filter(Boolean).join(' | ')}</span>
                              </span>
                            </span>
                          </button>
                        </PokerNearMePanelShell>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Tours */}
              {!isLoading && tourResults.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="trophy" label="Poker Tours" count={tourResults.length} />
                  <div className="gso-result-list">
                    {tourResults.slice(0, phase === 'results' ? visibleResultCount : 8).map(t => <TourResultCard key={t.id || t.tour_code} tour={t} onClick={(tour, e) => openDetail(tour, 'tour', e?.currentTarget)} />)}
                  </div>
                </div>
              )}

              {/* Series */}
              {!isLoading && seriesResults.length > 0 && (
                <div className="gso-section">
                  <SectionHeader icon="calendar" label="Poker Series" count={seriesResults.length} />
                  <div className="gso-result-list">
                    {seriesResults.slice(0, phase === 'results' ? visibleResultCount : 8).map(s => <SeriesResultCard key={s.id || s.name} series={s} onClick={(series, e) => openDetail(series, 'series', e?.currentTarget)} />)}
                  </div>
                </div>
              )}
              {!isLoading && phase === 'results' && Math.max(venueResults.length, tourResults.length, seriesResults.length, dailyMatches.length) > visibleResultCount && (
                <button type="button" className="gso-retry" onClick={() => setVisibleResultCount(count => count + 20)}>
                  <span className="gso-retry__label">Show More Results</span>
                </button>
              )}
            </div>
          )}
        </div>

        </div>

        {/* ───── DETAIL MODAL — inside overlay at z:10010 ───── */}
        {detailItem && (
          <DetailModal
            item={detailItem.item}
            type={detailItem.type}
            onClose={() => setDetailItem(null)}
            onNavigate={(path) => { setDetailItem(null); onClose?.(); router.push(path); }}
          />
        )}
      </div>
    </>
  );
}
