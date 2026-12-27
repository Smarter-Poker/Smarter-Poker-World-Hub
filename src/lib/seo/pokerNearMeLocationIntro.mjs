/**
 * Answer first intros for Poker Near Me state and city pages.
 * Every fact comes from the venue rows on that page. Empty data yields a
 * short honest sentence and invents no rooms, games or hours.
 */

import { roomGames, roomHours, roomStakes } from '../poker-near-me/roomFacts.mjs';

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function pokerNearMeLocationIntro({
  city = '',
  stateName = '',
  stateCode = '',
  venues = [],
  metro = false,
  radiusMiles = null,
} = {}) {
  const rows = Array.isArray(venues) ? venues : [];
  const place = city
    ? `${String(city).trim()}, ${String(stateName || stateCode).trim()}`
    : String(stateName || stateCode || 'The United States').trim();
  const heading = city
    ? `${metro ? 'Poker Rooms Near' : 'Poker Rooms In'} ${String(city).trim()}, ${String(stateCode || stateName).trim()}`
    : `Poker Rooms In ${String(stateName || stateCode || 'The United States').trim()}`;

  if (!rows.length) {
    return {
      heading,
      intro: `${heading}. The Live Directory Currently Lists No Poker Rooms For ${place}.`,
      venueCount: 0,
      games: [],
      stakes: [],
      hoursNoted: 0,
    };
  }

  const games = unique(rows.flatMap((venue) => roomGames(venue))).slice(0, 6);
  const stakes = unique(rows.flatMap((venue) => roomStakes(venue, 4))).slice(0, 6);
  const hoursNoted = rows.filter((venue) => roomHours(venue)).length;
  const cities = unique(rows.map((venue) => String(venue.city || '').trim()));
  const count = rows.length;
  const roomWord = count === 1 ? 'Poker Room' : 'Poker Rooms';

  const parts = metro
    ? [
      `${heading}. The Live Directory Lists No Poker Room In ${String(city).trim()} Itself.`,
      `Smarter.Poker Lists ${count} ${roomWord} Within ${radiusMiles || 60} Miles Of ${place} From The Live Directory.`,
    ]
    : [
      `${heading}. Smarter.Poker Lists ${count} ${roomWord} In ${place} From The Live Directory.`,
    ];
  if (!city && cities.length) {
    parts.push(`${cities.length} ${cities.length === 1 ? 'City Has' : 'Cities Have'} At Least One Listed Room.`);
  }
  if (games.length) {
    parts.push(`Games On File Include ${games.join(', ')}.`);
  }
  if (stakes.length) {
    parts.push(`Published Cash Stakes Include ${stakes.join(', ')}.`);
  }
  if (hoursNoted) {
    parts.push(`${hoursNoted} ${hoursNoted === 1 ? 'Room Lists' : 'Rooms List'} Hours.`);
  }
  parts.push('Open A Room Profile For The Schedule, Address And Phone Number On File, Then Call Before You Travel.');

  return {
    heading,
    intro: parts.join(' '),
    venueCount: count,
    games,
    stakes,
    hoursNoted,
  };
}
