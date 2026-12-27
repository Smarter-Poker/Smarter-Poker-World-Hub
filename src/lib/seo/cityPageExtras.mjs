/**
 * Extra city page sections from real rows only: tournaments, public home
 * games in that city, and opted in online clubs. Clubs have no street
 * address, so they are listed as online clubs, never as local rooms.
 */

import { cityTitleToSlug } from '../home-games/locationUtils.js';
import { publicHomeGameLinks } from '../home-games/publicHomeGameLinks.mjs';

export function homeGamesInCity(rows, { state, city }) {
  const stateCode = String(state || '').trim().toUpperCase();
  const citySlug = cityTitleToSlug(city);
  return publicHomeGameLinks(
    (Array.isArray(rows) ? rows : []).filter((row) => (
      String(row.location_state || row.state || '').trim().toUpperCase() === stateCode
      && cityTitleToSlug(row.location_city || row.city) === citySlug
    )),
  );
}

export function cityFaqExtras({ city, stateName, homeGames = [], clubs = [], weekendCount = 0, metro = false }) {
  const place = `${city}, ${stateName}`;
  const faqs = [];
  faqs.push({
    question: `Are There Poker Tournaments In ${place} This Weekend?`,
    answer: weekendCount > 0
      ? `Yes. Smarter.Poker Lists ${weekendCount} Published ${weekendCount === 1 ? 'Tournament' : 'Tournaments'} In ${place} This Friday To Sunday, From The Schedules Each Room Publishes.`
      : `No Published Weekend Tournament Is On File For ${place} Right Now. Open The Weekend Page For The Next Upcoming Events And The Rooms In This Area.`,
  });
  faqs.push({
    question: `Are There Public Home Games In ${place}?`,
    answer: homeGames.length
      ? `Yes. ${homeGames.length} Public Home ${homeGames.length === 1 ? 'Game Lists' : 'Games List'} ${city} As The City. The Street Address Stays Hidden Until The Host Confirms A Seat.`
      : `Smarter.Poker Lists No Public Home Game In ${place} Today. Hosts Can List A Game Free, And The Public Page Shows City And State Only.`,
  });
  faqs.push({
    question: `Can I Join A Poker Club From ${place}?`,
    answer: clubs.length
      ? `Yes. ${clubs.length} Public ${clubs.length === 1 ? 'Club Has' : 'Clubs Have'} Opted Into The Smarter.Poker Directory. These Are Online Clubs, Not Cardrooms In ${city}.`
      : `Public Clubs Appear Here Only After They Opt In. Creating Or Joining A Club Is Free.`,
  });
  if (metro) {
    faqs.push({
      question: `Does ${city} Have A Poker Room In The City Itself?`,
      answer: `The Live Directory Lists No Poker Room In ${city} Itself. Nearby Rooms Outside The City Limits Are Listed On This Page And Invent None.`,
    });
  }
  return faqs;
}
