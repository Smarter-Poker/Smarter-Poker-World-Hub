// What a player can do right now, in one or two taps: the seat they still hold,
// their own club with its live tables, or the way into a first club.
import { countedAs } from './shortcuts.mjs';
import { phrase } from './words.mjs';
import { reviewPath, reviewProduct } from '../reviews/productReviews.mjs';

const ARENA = '/hub/club-arena';
const some = value => Math.max(0, Math.floor(Number(value)) || 0);
/** Words, numbers and clock times in the player's own language. */
const speaker = (words, language) => {
  const locale = !words || !language || language === 'en' ? 'en-US' : language;
  const say = (name, ...values) => phrase(words, name, ...values);
  return { say, locale, many: (count, name) => say(count === 1 ? name + '1' : name, count.toLocaleString(locale)) };
};
const ENGLISH = speaker(null, 'en');
const link = (path, id) => `${ARENA}/${path}/${encodeURIComponent(id)}`;

/** '1:30 PM' today, 'Tomorrow 1:30 AM' after midnight, 'In 12 Minutes' when close. */
export function startsIn(startsAt, now = new Date(), { say, many, locale } = ENGLISH) {
  const start = new Date(startsAt);
  const minutes = Math.ceil((start - now) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  if (minutes < 60) return many(minutes, 'gMinutes');
  const clock = start.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (start.toDateString() === now.toDateString()) return clock;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  return start.toDateString() === tomorrow.toDateString() ? say('gTomorrow', clock)
    : start.toLocaleDateString(locale, { month: 'short', day: 'numeric' }) + ' ' + clock;
}

const clubDetail = ({ cashGames, players }, { say, many }) => {
  if (![cashGames, players].every(n => Number.isSafeInteger(n) && n >= 0)) return { detail: say('gLobby') };
  return { detail: many(cashGames, 'gCash') + ' · ' + many(players, 'gPlayers'), counts: true };
};
const liveAt = (games, id) => games?.live?.[id] ?? (games?.club?.id === id ? games : {});

/** Holds the place while the answer is on its way, or if it never comes. */
const waitingFor = ({ say }) => ({ kind: 'arena', main: { href: ARENA, title: 'Poker Arena', detail: say('gArena') } });

/** The tournament this player is in, and how soon it needs them. */
function tournament(entered, now, { say, ...speech }) {
  if (!entered?.id) return null;
  // Between two days of play there is nothing to join yet, so it never leads.
  if (entered.bagged) return { minutes: Infinity, href: link('tournaments', entered.id), title: say('gTour'), detail: say('gBagged') };
  const minutes = entered.live ? 0 : (new Date(entered.startsAt) - now) / 60000;
  if (Number.isNaN(minutes)) return null;
  const when = entered.live ? '' : startsIn(entered.startsAt, now, { say, ...speech });
  return {
    minutes, href: link('tournaments', entered.id), title: say('gTour'),
    detail: entered.live ? say('gPlaying') : when ? say('gStarts', when) : say('gStarting'),
  };
}
const box = ({ href, title, detail }) => ({ href, title, detail });
const cashOuts = (requests, count, { say, locale }) => ({
  // Management decides in the cashier; an agent's own queue is on the agent dashboard.
  href: requests.staff === false ? `${ARENA}/agent-dashboard?club=${encodeURIComponent(requests.clubId)}&tab=cashouts` : `${link('clubs', requests.clubId)}/cashier`, title: say('cutRequests'), detail: count ? say('gWaiting', count.toLocaleString(locale)) : say('gNoneWaiting') });

/**
 * A game a player who holds chips and has never played can sit down in now
 * (public.hub_first_game). With 25 chips most games are out of reach, and until
 * 2026-12-26 nothing said which are not: 42 of 171 verified players never played.
 */
export function firstGame(offer) {
  if (!offer?.id || !['table', 'tournament', 'waitlist'].includes(offer.kind) || !(Number(offer.chips) > 0)) return null;
  const href = offer.kind === 'table' ? `${link('table', offer.id)}?buyin=1`
    : offer.kind === 'tournament' ? link('tournaments', offer.id) : offer.clubId ? link('clubs', offer.clubId) : ARENA;
  return { ...offer, href, chips: Number(offer.chips), cost: Number(offer.cost) || 0 };
}

/** What that game asks of the player, in one line, for the screen that offers it. */
export function sayFirstGame(game) {
  const cost = game.cost.toLocaleString();
  if (game.kind === 'table') return `A Seat Is Open. Sit Down With ${cost} Chips.`;
  if (game.kind === 'waitlist') return `This Table Is Full. Join The Waiting List And Sit Down With ${cost} Chips.`;
  const when = startsIn(game.startsAt);
  const entry = game.cost > 0 ? `Entry Is ${cost} Chips.` : 'Entry Is Free.';
  return when ? `Starts ${when}. ${entry}` : entry;
}

/** What the strip says on its own. It always says something true, so the art never moves for it. */
function automatic(games, now, speech, left, askTown) {
  const { say } = speech;
  if (!games || typeof games !== 'object') return waitingFor(speech);
  const { club, seat, requests } = games;
  const pinned = left?.kind === 'club' && !left.gone && !leftClub(left.id, games);
  const selected = pinned ? left.id.slice(5) : club?.id;
  const { nextEvent } = liveAt(games, selected);
  const entry = tournament(games.entered, now, speech);
  if (seat?.id) {
    return { kind: 'seat', main: { href: link('table', seat.id), title: say('gSeat'), detail: seat.name || say('gSeatHint') } };
  }
  const home = club?.id
    ? { href: link('clubs', club.id), title: club.name || say('gMyClub'), ...clubDetail(liveAt(games, club.id), speech) }
    : { href: `${ARENA}/clubs-list?join=true`, title: say('gJoin'), detail: say('gJoinHint') };
  const waiting = some(requests?.toMe) && requests.clubId ? cashOuts(requests, some(requests.toMe), speech) : null;
  const first = firstGame(games.firstGame);
  if (first && !entry && !pinned) {
    return { kind: 'first', main: { href: first.href, title: say('gFirst'), detail: say('gFirstHint', first.chips.toLocaleString(speech.locale), first.name || '') }, side: waiting ?? home };
  }
  // Inside the hour the tournament leads and the club moves over for it.
  if (entry && entry.minutes <= 60) return { kind: 'tournament', main: box(entry), side: waiting ?? home };
  const when = nextEvent?.id ? startsIn(nextEvent.startsAt, now, speech) : '';
  const asked = reviewProduct(games.reviewInvite);
  const review = asked && { href: `${reviewPath(asked.id)}#write`, title: say('gReview'), detail: say('gReviewHint') };
  // A real table a few miles away starts once. The club's next event comes round again.
  const near = games.pokerTonight?.id ? { href: /^\/hub\/poker-near-me\/tournament\/[0-9a-f-]{36}$/.test(games.pokerTonight.href) ? games.pokerTonight.href : '/hub/home-games/imported/' + encodeURIComponent(games.pokerTonight.id), title: say('gTonight'), counted: 'poker-near-me',
    detail: [games.pokerTonight.clock, Number.isInteger(games.pokerTonight.miles) && say('gMiles', games.pokerTonight.miles.toLocaleString(speech.locale))].filter(Boolean).join(' · ') } : null;
  const event = club?.id && when ? { href: link('tournaments', nextEvent.id), title: say('gEvent'), detail: when } : null;
  // Asked where nothing else would be shown, and over the club's next event once a day.
  const town = games.askTown === true && (askTown || !event) ? { href: '/hub/near-you', title: say('gTown'), counted: 'poker-near-me', detail: say('gTownHint'), town: true } : null;
  const side = waiting ?? (entry && box(entry)) ?? review ?? near ?? town ?? event;
  return { kind: club?.id ? 'club' : 'join', main: home, ...(side ? { side } : {}) };
}

/** True only when the live answer lists this player's clubs and this is not one of them. */
export const leftClub = (id, games) => id.startsWith('club:') && Array.isArray(games?.clubs) && !games.clubs.some(club => 'club:' + club.id === id);

/** One box the player chose. A club they have left, or a page that is gone, is not shown. */
function chosen(place, games, speech) {
  const found = chosenBox(place, games, speech);
  return found && { ...found, counted: countedAs(place.id) };
}
function chosenBox(place, games, speech) {
  if (!place || place.gone) return null;
  if (place.kind === 'requests') return games?.requests?.clubId ? cashOuts(games.requests, some(games.requests.waiting), speech) : null;
  if (place.kind !== 'club') {
    const quiet = { page: 'gPage', room: 'gRoom', player: 'gProfile' }[place.kind] ?? 'gNow';
    return { href: place.href, title: place.label, detail: place.activity?.long ?? speech.say(quiet) };
  }
  const id = place.id.slice('club:'.length);
  if (leftClub(place.id, games)) return null;
  return { href: place.href, title: place.label, ...clubDetail(liveAt(games, id), speech) };
}

// A chosen box keeps its place until the player is needed at a table.
const NEEDED_MINUTES = 15;

/** The strip with the player's own choices. A held seat, or a tournament about to start, comes first. */
export function gamesStrip(games, now = new Date(), { left = null, right = null, words = null, language = 'en', askTown = false } = {}) {
  const speech = speaker(words, language);
  const auto = automatic(games, now, speech, left, askTown);
  const needed = auto.kind === 'seat' || (auto.kind === 'tournament' && tournament(games.entered, now, speech).minutes <= NEEDED_MINUTES);
  const mine = needed ? null : chosen(left, games, speech);
  const second = right === 'none' ? null : chosen(right, games, speech);
  if (!mine && !second && right !== 'none') return auto;
  // The tournament never disappears because its box was taken.
  const own = mine && auto.kind === 'tournament' ? auto.main : auto.side;
  const side = right === 'none' ? null : second ?? own;
  return { kind: auto.kind, custom: Boolean(mine || second), main: mine ?? auto.main, ...(side ? { side } : {}) };
}
