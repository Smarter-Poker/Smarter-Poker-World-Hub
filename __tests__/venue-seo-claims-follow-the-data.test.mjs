// SEO honesty (2026-11-28). /hub/venues/1828 printed "Daily Poker Tournaments
// Are Scheduled." in its overview and meta copy directly above "No Current
// Tournament Schedule Is Available": the kernel read the has_tournaments flag,
// not the schedule the page lists. Every claim in the venue kernel, the FAQ
// (and its FAQPage JSON-LD) and the meta description now follows the record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildVenueFactKernel,
  buildVenuePaaQuestions,
  buildVenueFaqJsonLd,
  buildVenueOfferSentence,
  venueListedTournamentCount,
  venueSeoFacts,
} from '../src/lib/poker-near-me/venueAeo.mjs';

// The 1828 shape: flagged as a tournament room, nothing listed, no hours, no
// table count, no reviews.
const EMPTY_ROOM = {
  id: 1828,
  name: 'Sample Card Room',
  city: 'Round Rock',
  state: 'TX',
  venue_type: 'card_room',
  has_tournaments: true,
  daily_tournaments: [],
  hours: null,
  poker_tables: null,
  review_count: 0,
};

const FULL_ROOM = {
  ...EMPTY_ROOM,
  address: '1401 S IH 35',
  latitude: 30.5,
  longitude: -97.7,
  hours: 'Open 24 Hours',
  poker_tables: 40,
  review_count: 12,
  daily_tournaments: [{ source_url: 'https://example.test', schedules: [{ tournament_name: 'Noon' }, { tournament_name: 'Night' }, null] }],
};

const BANNED = [/daily poker tournaments are scheduled/i, /\bverified\b/i, /multiple tables/i, /check current room schedule/i, /live games/i];

test('the listed tournament count is the rows the schedule section renders', () => {
  assert.equal(venueListedTournamentCount(EMPTY_ROOM), 0);
  assert.equal(venueListedTournamentCount(FULL_ROOM), 2, 'null rows are not tournaments');
  assert.equal(venueListedTournamentCount({ daily_tournaments: [{ tournament_name: 'Flat Row' }, {}] }), 1);
  assert.equal(venueListedTournamentCount({}), 0);
  assert.deepEqual(venueSeoFacts(EMPTY_ROOM), { tournamentCount: 0, reportsTournaments: true, hours: null, tables: null, address: null });
});

test('a flagged room with nothing listed never claims a schedule, hours, tables or verification', () => {
  const kernel = buildVenueFactKernel(EMPTY_ROOM);
  for (const re of BANNED) assert.doesNotMatch(kernel, re, `kernel: ${kernel}`);
  assert.match(kernel, /No current tournament schedule is listed\./);
  assert.doesNotMatch(kernel, /Operating hours/);
  assert.doesNotMatch(kernel, /tournament schedule on Smarter/);

  const qa = buildVenuePaaQuestions(EMPTY_ROOM);
  const text = qa.map((q) => `${q.question} ${q.answer}`).join(' ');
  for (const re of BANNED) assert.doesNotMatch(text, re, `faq: ${text}`);
  assert.equal(qa.length, 3, 'the table-count question is left out when the count is unknown');
  assert.match(qa[1].answer, /does not have confirmed operating hours/);
  assert.match(qa[2].answer, /no current tournament schedule is available/);
  assert.doesNotMatch(qa[2].answer, /^Yes/);

  assert.equal(buildVenueOfferSentence(EMPTY_ROOM), '', 'nothing on file, nothing promised');
});

test('a room with data states exactly that data', () => {
  const kernel = buildVenueFactKernel(FULL_ROOM);
  assert.match(kernel, /featuring 40 poker tables\./);
  assert.match(kernel, /Operating hours: Open 24 Hours\./);
  assert.match(kernel, /2 tournaments are listed on its current schedule\./);
  assert.match(kernel, /See the tournament schedule, directions and player reviews on Smarter\.Poker\./);

  const qa = buildVenuePaaQuestions(FULL_ROOM);
  assert.equal(qa.length, 4);
  assert.match(qa[2].answer, /^Yes\. Sample Card Room has 2 tournaments listed/);
  assert.match(qa[3].answer, /has 40 poker tables in Round Rock, TX/);

  assert.equal(buildVenueOfferSentence(FULL_ROOM), ' See the tournament schedule, hours, directions and player reviews on Smarter.Poker.');
  assert.equal(buildVenueOfferSentence({ ...FULL_ROOM, review_count: 0, hours: null }, 0), ' See directions on Smarter.Poker.');
});

test('a room that does not report tournaments says so plainly', () => {
  const qa = buildVenuePaaQuestions({ ...EMPTY_ROOM, has_tournaments: false });
  assert.equal(qa[2].answer, 'No current tournament schedule is listed for Sample Card Room on Smarter.Poker.');
});

test('the FAQPage JSON-LD carries the same honest answers the page renders', () => {
  const node = buildVenueFaqJsonLd(EMPTY_ROOM, 'https://smarter.poker/hub/venues/1828');
  const rendered = buildVenuePaaQuestions(EMPTY_ROOM);
  assert.deepEqual(node.mainEntity.map((q) => q.name), rendered.map((q) => q.question));
  assert.deepEqual(node.mainEntity.map((q) => q.acceptedAnswer.text), rendered.map((q) => q.answer));
});

test('the venue page meta description no longer hard-codes its closing promise', () => {
  const page = readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /Live games, tournament schedule, hours, directions and player reviews\./);
  assert.match(page, /description \+= buildVenueOfferSentence\(venue, scheduleCount\);/);
});
