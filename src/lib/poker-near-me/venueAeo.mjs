/**
 * VENUE AEO EXTRACTIVE KERNELS & CONVERSATIONAL PAA (Phase 1 of AEO)
 *
 * Implements concise 40-60 word factual extractive summaries ("Fact Kernels")
 * and structured conversational Q&A items ("People Also Ask") for poker venues.
 * Generates Schema.org FAQPage and SpeakableSpecification JSON-LD for AI search engines.
 */

import { seriesHeadlineFigures } from './seriesHeadline.mjs';

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

/**
 * EVERY CLAIM IS READ FROM THE RECORD (2026-11-28).
 *
 * The kernel said "Daily poker tournaments are scheduled." whenever the
 * venue's has_tournaments flag was set, so /hub/venues/1828 told search
 * engines (and, title-cased, its own readers) that tournaments were
 * scheduled directly above "No Current Tournament Schedule Is Available".
 * It also called every venue "verified", printed "multiple tables" when the
 * table count was unknown and "Operating hours: check current room
 * schedule" when no hours were on file. A claim now appears only when the
 * data behind it is on the record the page renders:
 *
 *   tournaments listed  -> venue.daily_tournaments schedule rows (the rows
 *                          the page's own schedule section shows)
 *   hours               -> venue.hours
 *   table count         -> venue.poker_tables > 0
 *   address             -> venue.address
 *
 * Live game reports are read by the browser after load, so server-rendered
 * copy never claims them.
 */

/** Tournament rows the venue page lists right now (either schedule shape). */
export function venueListedTournamentCount(venue) {
  if (!venue || !Array.isArray(venue.daily_tournaments)) return 0;
  return venue.daily_tournaments.reduce((total, dt) => {
    if (!dt) return total;
    if (Array.isArray(dt.schedules)) return total + dt.schedules.filter(Boolean).length;
    return total + (dt.tournament_name ? 1 : 0);
  }, 0);
}

/** The facts the copy may state, each derived from the record. */
export function venueSeoFacts(venue) {
  const tables = Number(venue?.poker_tables);
  const hours = clean(venue?.hours);
  return {
    tournamentCount: venueListedTournamentCount(venue),
    reportsTournaments: Boolean(venue?.has_tournaments),
    hours: hours || null,
    tables: Number.isFinite(tables) && tables > 0 ? Math.round(tables) : null,
    address: clean(venue?.address) || null,
  };
}

function tournamentPhrase(count) {
  return `${count} tournament${count === 1 ? '' : 's'}`;
}

function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * The closing "See ... on Smarter.Poker." sentence of a venue's meta
 * description, listing only what its record actually carries. It used to
 * close every description with "Live games, tournament schedule, hours,
 * directions and player reviews." whatever the room had.
 */
export function buildVenueOfferSentence(venue, scheduleCount = venueListedTournamentCount(venue)) {
  const facts = venueSeoFacts(venue);
  const items = [];
  if (scheduleCount > 0) items.push('the tournament schedule');
  if (facts.hours) items.push('hours');
  const lat = parseFloat(venue?.latitude);
  const lng = parseFloat(venue?.longitude);
  if (facts.address || (Number.isFinite(lat) && Number.isFinite(lng))) items.push('directions');
  if (Number(venue?.review_count) > 0) items.push('player reviews');
  if (items.length === 0) return '';
  return ` See ${joinList(items)} on Smarter.Poker.`;
}

/**
 * Builds a deterministic factual summary of a venue, optimized for direct
 * extraction by AI search engines (Google AI Overviews, Perplexity).
 */
export function buildVenueFactKernel(venue) {
  if (!venue || !venue.name) return '';
  const facts = venueSeoFacts(venue);
  const name = clean(venue.name);
  const city = clean(venue.city);
  const state = clean(venue.state);
  const loc = city && state ? `${city}, ${state}` : state || city || 'the United States';
  const type = clean(venue.venue_type || 'poker room').replace(/_/g, ' ');
  const tables = facts.tables ? ` featuring ${facts.tables} poker tables` : '';
  const parts = [`${name} is a ${type} located in ${loc}${tables}.`];
  if (facts.hours) parts.push(`Operating hours: ${facts.hours}.`);
  if (facts.tournamentCount > 0) {
    parts.push(`${tournamentPhrase(facts.tournamentCount)} ${facts.tournamentCount === 1 ? 'is' : 'are'} listed on its current schedule.`);
  } else {
    parts.push('No current tournament schedule is listed.');
  }
  const offered = [];
  if (facts.tournamentCount > 0) offered.push('the tournament schedule');
  offered.push('directions', 'player reviews');
  parts.push(`See ${joinList(offered)} on Smarter.Poker.`);
  return parts.join(' ');
}

/**
 * Generates conversational People Also Ask (PAA) question/answer pairs
 * reflecting real user search intents for this specific venue. A question
 * whose answer the record cannot support is left out rather than padded.
 */
export function buildVenuePaaQuestions(venue) {
  if (!venue || !venue.name) return [];
  const facts = venueSeoFacts(venue);
  const name = clean(venue.name);
  const city = clean(venue.city);
  const state = clean(venue.state);
  const loc = city && state ? `${city}, ${state}` : state || city || '';

  const questions = [
    {
      question: `Where Is ${name} Located?`,
      answer: facts.address
        ? `${name} is located at ${facts.address}${loc ? `, in ${loc}` : ''}. Interactive map coordinates and driving directions are available on Smarter.Poker.`
        : `${name} is located in ${loc || 'the United States'}. See the venue profile on Smarter.Poker for location details.`,
    },
    {
      question: `What Are The Operating Hours At ${name}?`,
      answer: facts.hours
        ? `${name} lists operating hours as: ${facts.hours}. Hours may vary during major tournament series and holidays.`
        : `Smarter.Poker does not have confirmed operating hours for ${name}. Check with the venue before you go.`,
    },
    {
      question: `Does ${name} Run Poker Tournaments?`,
      answer: facts.tournamentCount > 0
        ? `Yes. ${name} has ${tournamentPhrase(facts.tournamentCount)} listed on its current schedule. View buy-ins, start times and guarantees on this profile.`
        : facts.reportsTournaments
          ? `${name} is listed as running tournaments, but no current tournament schedule is available on Smarter.Poker. Check with the venue for this week's events.`
          : `No current tournament schedule is listed for ${name} on Smarter.Poker.`,
    },
  ];
  if (facts.tables) {
    questions.push({
      question: `How Many Poker Tables Does ${name} Have?`,
      answer: `${name} has ${facts.tables} poker tables${loc ? ` in ${loc}` : ''}.`,
    });
  }
  return questions;
}

/**
 * Generates Schema.org FAQPage structured data from PAA questions.
 */
export function buildVenueFaqJsonLd(venue, canonicalUrl) {
  const questions = buildVenuePaaQuestions(venue);
  if (!questions.length) return null;
  const url = clean(canonicalUrl);

  return {
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    mainEntity: questions.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

/**
 * Generates SpeakableSpecification schema targeting the extractive kernel and quick facts.
 */
export function buildVenueSpeakableJsonLd(canonicalUrl) {
  const url = clean(canonicalUrl);
  return {
    '@type': 'SpeakableSpecification',
    '@id': `${url}#speakable`,
    cssSelector: ['.venue-aeo-kernel', '.info-grid'],
  };
}

/**
 * Builds a 40-60 word factual summary for a poker tournament series.
 * Accepts both snake_case DB/API records and camelCase SSR toSeoSeries objects.
 */
export function buildSeriesFactKernel(series, venueName, dateRange) {
  if (!series || !series.name) return '';
  const name = clean(series.name);
  const vName = venueName ? clean(venueName) : 'verified host venues';
  const dates = dateRange ? clean(dateRange) : 'scheduled dates';
  // The parent row first, then the events it publishes. Never a placeholder:
  // "a TBD Main Event buy-in with competitive prize pools" printed on 55 of
  // 57 upcoming series whose events carry real buy-ins and guarantees.
  const figures = seriesHeadlineFigures(series);
  const money = (value) => `$${Number(value).toLocaleString('en-US')}`;
  const withTotal = figures.totalGuaranteed
    ? ` with ${money(figures.totalGuaranteed)} in total guarantees across scheduled events.`
    : '.';
  let schedule;
  if (figures.mainEventBuyin) {
    schedule = `The schedule features a ${money(figures.mainEventBuyin)} Main Event buy-in${withTotal}`;
  } else if (figures.buyinMin) {
    schedule = figures.buyinMin === figures.buyinMax
      ? `Event buy-ins are ${money(figures.buyinMin)}${withTotal}`
      : `Event buy-ins run from ${money(figures.buyinMin)} to ${money(figures.buyinMax)}${withTotal}`;
  } else if (figures.totalGuaranteed) {
    schedule = `The schedule carries ${money(figures.totalGuaranteed)} in total guarantees across scheduled events.`;
  } else {
    schedule = 'Buy-ins and guarantees are listed event by event as the schedule is published.';
  }

  return `${name} is an official poker tournament series running at ${vName} during ${dates}. ${schedule} Explore complete event dates, blind structures, and tournament results on Smarter.Poker.`;
}

/**
 * Generates conversational People Also Ask (PAA) question/answer pairs for tournament series.
 * Accepts both snake_case DB/API records and camelCase SSR toSeoSeries objects.
 */
export function buildSeriesPaaQuestions(series, venueName, dateRange) {
  if (!series || !series.name) return [];
  const name = clean(series.name);
  const vName = venueName ? clean(venueName) : 'the host card room';
  const dates = dateRange ? clean(dateRange) : 'the published series window';
  const figures = seriesHeadlineFigures(series);
  const money = (value) => `$${Number(value).toLocaleString('en-US')}`;
  const buyinRange = figures.buyinMin
    ? (figures.buyinMin === figures.buyinMax
      ? money(figures.buyinMin)
      : `${money(figures.buyinMin)} to ${money(figures.buyinMax)}`)
    : null;
  const mainBuyinAnswer = figures.mainEventBuyin
    ? `The Main Event buy-in for ${name} is ${money(figures.mainEventBuyin)}. Satellite qualifiers and multi-flight starting days are detailed on the event schedule.`
    : buyinRange
      ? `${name} has not named a Main Event on its published schedule. Event buy-ins run ${buyinRange}, listed event by event on the schedule.`
      : `${name} has not published its Main Event buy-in yet. Buy-ins are listed event by event as the schedule is released.`;
  const guaranteeAnswer = figures.totalGuaranteed
    ? `${name} features ${money(figures.totalGuaranteed)} in prize pool guarantees across its championship schedule.`
    : `${name} has not published guaranteed prize pools yet. Guarantees are listed event by event as they are announced.`;

  return [
    {
      question: `When Does ${name} Take Place?`,
      answer: `${name} runs during ${dates} at ${vName}. Check the full daily tournament calendar on Smarter.Poker for event start times and registration deadlines.`,
    },
    {
      question: `What Is The Main Event Buy-In For ${name}?`,
      answer: mainBuyinAnswer,
    },
    {
      question: `Where Is ${name} Being Hosted?`,
      answer: `${name} is held at ${vName}. Find verified address coordinates, poker room amenities, and hotel details on Smarter.Poker.`,
    },
    {
      question: `What Are The Guaranteed Prize Pools For ${name}?`,
      answer: guaranteeAnswer,
    },
  ];
}

/**
 * Generates Schema.org FAQPage structured data from Series PAA questions.
 */
export function buildSeriesFaqJsonLd(series, venueName, dateRange, canonicalUrl) {
  const questions = buildSeriesPaaQuestions(series, venueName, dateRange);
  if (!questions.length) return null;
  const url = clean(canonicalUrl);

  return {
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    mainEntity: questions.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

/**
 * Generates SpeakableSpecification schema targeting series extractive kernel and stats grid.
 */
export function buildSeriesSpeakableJsonLd(canonicalUrl) {
  const url = clean(canonicalUrl);
  return {
    '@type': 'SpeakableSpecification',
    '@id': `${url}#speakable`,
    cssSelector: ['.series-aeo-kernel', '.stats-grid-dl'],
  };
}
