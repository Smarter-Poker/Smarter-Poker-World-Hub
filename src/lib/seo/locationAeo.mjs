/**
 * Location AEO & Conversational Search Enrichment
 *
 * Provides extractive factual summaries, People Also Ask (PAA) conversational Q&A,
 * and Schema.org FAQPage structured data for State and Metro/City poker directories.
 *
 * Answers are read from the rooms on the page. They used to be fixed sentences:
 * every city "typically spread" Omaha and mixed games, every state hosted
 * tournaments, and every room had real-time table counts, which the directory
 * has never had (.agent/workflows/live-cash-games-policy.md). A question with no
 * data behind it is left out.
 *
 * Strict Title Case compliance is maintained across all questions and answers.
 */

import { getStatePokerLegality } from '../poker-near-me/stateLegality.mjs';
import { roomFactLines, roomGames } from '../poker-near-me/roomFacts.mjs';

function clean(str) {
  return String(str || '').trim();
}

const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} And ${items[items.length - 1]}`);
const roomsWord = (n) => `${n} ${n === 1 ? 'Room' : 'Rooms'}`;

/**
 * Builds conversational PAA questions and answers for a state or city poker directory.
 */
export function buildLocationPaaQuestions({ stateName, stateCode, city, venueCount, topVenues = [], metro = false, radiusMiles = null }) {
  const stateLabel = clean(stateName || stateCode);
  const loc = city ? (stateLabel ? `${clean(city)}, ${stateLabel}` : clean(city)) : (stateLabel || 'The United States');
  const count = Number(venueCount) || 0;
  const venuesSample = topVenues.slice(0, 3).map((v) => clean(v.name)).filter(Boolean);
  const sampleList = venuesSample.length > 0 ? venuesSample.join(', ') : 'licensed cardrooms';

  const questions = [];

  if (city) {
    questions.push({
      question: `Are There Poker Rooms In ${loc}?`,
      answer: metro && count > 0
        ? `The Live Directory Lists No Poker Room In ${clean(city)} Itself. Smarter.Poker Lists ${count} Poker ${count === 1 ? 'Room' : 'Rooms'} Within ${radiusMiles || 60} Miles Of ${loc}${venuesSample.length ? `: ${list(venuesSample)}${count > venuesSample.length ? ', Among Others' : ''}` : ''}.`
        : count > 0
        ? `Yes. Smarter.Poker Has ${count} Listed Poker ${count === 1 ? 'Room' : 'Rooms'} In ${loc}${venuesSample.length ? `: ${list(venuesSample)}${count > venuesSample.length ? ', Among Others' : ''}` : ''}.`
        : `Smarter.Poker Has No Listed Poker Room In ${loc} Today.`,
    });

    const described = topVenues
      .map((v) => ({ name: clean(v?.name), facts: roomFactLines(v) }))
      .filter((v) => v.name && v.facts.length)
      .slice(0, 3);
    if (described.length) {
      questions.push({
        question: `Where Can I Play Poker In ${clean(city)}?`,
        answer: `${described.map((v) => `${v.name}: ${v.facts.join('; ')}.`).join(' ')} Call The Room Before You Travel.`,
      });
    }

    const games = new Map();
    for (const venue of topVenues) for (const game of roomGames(venue)) games.set(game, (games.get(game) || 0) + 1);
    if (games.size) {
      questions.push({
        question: `What Poker Games Are Offered In ${clean(city)}?`,
        answer: `Games On File: ${list([...games].sort((x, y) => y[1] - x[1]).map(([game, n]) => `${game} At ${roomsWord(n)}`))}.`,
      });
    }
  } else if (stateName || stateCode) {
    const sName = clean(stateName || stateCode);
    const legality = getStatePokerLegality(stateCode);

    questions.push({
      question: `Is Poker Legal In ${sName}?`,
      answer: `${legality.summary} Status: ${legality.status}. Governing Framework: ${legality.statutes}. ${legality.keyTakeaway}`,
    });

    questions.push({
      question: `How Many Poker Rooms Are In ${sName}?`,
      answer: count > 0
        ? `There ${count === 1 ? 'is 1 listed poker venue' : `are ${count} listed poker venues`} in ${sName}${venuesSample.length ? `, including ${sampleList}` : ''}. Browse complete directories by city on Smarter.Poker.`
        : `Licensed poker rooms, charity poker halls, and commercial casinos across ${sName} are tracked in the Smarter.Poker venue directory.`,
    });

    questions.push({
      question: `Are Home Poker Games Legal In ${sName}?`,
      answer: `${legality.socialHomeGames}. Consult local county and municipal statutes for additional recreational home game guidelines.`,
    });

    const cities = new Map();
    for (const venue of topVenues) if (clean(venue?.city)) cities.set(clean(venue.city), (cities.get(clean(venue.city)) || 0) + 1);
    if (cities.size) {
      const most = [...cities].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 5);
      questions.push({
        question: `What Cities Have Poker Rooms In ${sName}?`,
        answer: `${cities.size} ${cities.size === 1 ? 'City Has' : 'Cities Have'} A Listed Room${cities.size > 5 ? '. The Most Are In' : ':'} ${list(most.map(([name, n]) => `${name} (${n})`))}.`,
      });
    }

    const withTournaments = topVenues.filter((v) => v?.has_tournaments).map((v) => clean(v.name)).filter(Boolean);
    if (withTournaments.length) {
      questions.push({
        question: `Are Poker Tournaments Hosted In ${sName}?`,
        answer: `Yes. ${roomsWord(withTournaments.length)} In ${sName} ${withTournaments.length === 1 ? 'Is' : 'Are'} Listed With Tournaments, Including ${list(withTournaments.slice(0, 3))}.`,
      });
    }
  } else {
    // National directory
    questions.push({
      question: 'How Can I Find Poker Rooms Near Me?',
      answer: 'Use the Smarter.Poker directory to browse poker rooms, casinos, card clubs, and daily tournament schedules across all 50 states.',
    });
    questions.push({
      question: 'What Types Of Poker Venues Are Listed On Smarter.Poker?',
      answer: 'The directory catalogs commercial casinos, licensed cardrooms, charity poker halls, and social poker clubs, with the games, stakes and hours on file for each.',
    });
  }

  return questions;
}

/**
 * Builds Schema.org FAQPage structured data for a location page.
 */
export function buildLocationFaqJsonLd({ stateName, stateCode, city, venueCount, topVenues = [], canonicalUrl, metro = false, radiusMiles = null, extraFaqs = [] }) {
  const questions = [
    ...buildLocationPaaQuestions({ stateName, stateCode, city, venueCount, topVenues, metro, radiusMiles }),
    ...(Array.isArray(extraFaqs) ? extraFaqs : []),
  ];
  if (!questions.length) return null;
  const url = clean(canonicalUrl);

  return {
    '@context': 'https://schema.org',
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
