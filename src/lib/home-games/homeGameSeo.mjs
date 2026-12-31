/**
 * The meta description for a public home game page.
 *
 * WHY THIS EXISTS (2026-09-18). The page used the operator's own
 * description verbatim whenever they wrote one, and only fell back to a
 * generated sentence when they wrote nothing:
 *
 *   (group.description || page.description || `Join ${name}...`).slice(0, 160)
 *
 * /hub/home-games/saturday-night-poker-club was therefore published to
 * Google with a sixteen-character description, "Weekly home game", measured
 * live on 2026-09-18. A short operator note is not a bad description, it is
 * an incomplete one: the fix keeps their words and completes them with the
 * facts the record already has, instead of discarding either.
 *
 * MIN is the length the live SEO contract requires of an indexable page;
 * MAX is where Google truncates a snippet.
 */
export const DESCRIPTION_MIN = 60;
export const DESCRIPTION_MAX = 160;

const clean = (x) => (typeof x === 'string' ? x.trim().replace(/\s+/g, ' ') : '');
const sentence = (x) => (/[.!?]$/.test(x) ? x : `${x}.`);

/**
 * @param {object} v
 * @param {string} v.name        the game's name
 * @param {string} [v.city]
 * @param {string} [v.state]
 * @param {string} [v.description] the operator's own words, any length
 * @param {string} [v.stakesLine]  e.g. "NLH 1/2"
 * @param {string} [v.schedule]    e.g. "Weekly · Saturday"
 * @returns {string} 60..160 characters wherever the record allows it
 */
export function homeGameDescription(v) {
  const name = clean(v?.name) || 'This Poker Home Game';
  const place = clean(v?.city) ? `${clean(v.city)}${clean(v?.state) ? `, ${clean(v.state)}` : ''}` : clean(v?.state);
  const own = clean(v?.description);
  const stakes = clean(v?.stakesLine);
  const schedule = clean(v?.schedule);

  // The operator's words lead when they wrote any; otherwise the record does.
  let text = own ? sentence(own) : sentence(`${name} Is A Poker Home Game${place ? ` In ${place}` : ''}`);

  // Complete it with facts that are not already in it, longest-value first.
  const additions = [];
  if (own && place && !own.toLowerCase().includes(place.toLowerCase())) {
    additions.push(sentence(`${name} Plays In ${place}`));
  } else if (own && !own.toLowerCase().includes(name.toLowerCase())) {
    additions.push(sentence(name));
  }
  if (stakes && !text.toLowerCase().includes(stakes.toLowerCase())) additions.push(sentence(stakes));
  if (schedule && !text.toLowerCase().includes(schedule.toLowerCase())) additions.push(sentence(schedule));
  additions.push('See The Schedule, Stakes And How To Request A Seat On Smarter.Poker.');

  for (const add of additions) {
    if (text.length >= DESCRIPTION_MIN && text.length + 1 + add.length > DESCRIPTION_MAX) continue;
    if (text.length + 1 + add.length > DESCRIPTION_MAX && text.length >= DESCRIPTION_MIN) continue;
    text = `${text} ${add}`;
    if (text.length >= DESCRIPTION_MIN && text.length > DESCRIPTION_MAX - 20) break;
  }
  return text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…` : text;
}

export const GAME_TYPE_LABELS = {
  nlh: "No-Limit Hold'em",
  nlhe: "No-Limit Hold'em",
  plo: 'Pot-Limit Omaha',
  plo4: 'PLO',
  plo5: '5-Card PLO',
  plo8: 'PLO Hi-Lo',
  mixed: 'Mixed Games',
  limit: "Limit Hold'em",
  short_deck: 'Short Deck',
};

export const FREQUENCY_LABELS = {
  weekly: 'Weekly',
  biweekly: 'Every 2 Weeks',
  monthly: 'Monthly',
  irregular: 'Irregular',
  daily: 'Daily',
};

const title = (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

/** "monday,friday" as "Monday, Friday". */
export const daysLabel = (days) => clean(days).split(',').map((day) => day.trim()).filter(Boolean).map(title).join(', ');

/** Every cash game the host lists, or the one default game; empty when none is known. */
export function listedGames(group) {
  const tables = Array.isArray(group?.settings?.tables) ? group.settings.tables : [];
  const rows = tables.length ? tables : [{ game_type: group?.default_game_type, stakes: group?.default_stakes }];
  return [...new Set(rows.map(({ game_type: type, stakes }) => [
    GAME_TYPE_LABELS[clean(type).toLowerCase()] || clean(type).toUpperCase(), clean(stakes),
  ].filter(Boolean).join(' ')).filter(Boolean))];
}

/** The buy-in range the host typed, or ''. */
export function buyInLabel(group) {
  const [min, max] = [Number(group?.typical_buyin_min) || 0, Number(group?.typical_buyin_max) || 0];
  if (min && max) return min === max ? `$${min}` : `$${min} - $${max}`;
  return min ? `$${min}+` : max ? `Up To $${max}` : '';
}

/** The host's own schedule line, else frequency, days and start time as far as they are known. */
export function scheduleLabel(group) {
  const own = clean(group?.settings?.schedule_summary);
  if (own) return own;
  const time = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(clean(group?.typical_time));
  const frequency = clean(group?.frequency);
  return [FREQUENCY_LABELS[frequency] || (frequency && title(frequency)), daysLabel(group?.typical_day),
    time && `${Number(time[1]) % 12 || 12}:${time[2]} ${Number(time[1]) < 12 ? 'AM' : 'PM'}`].filter(Boolean).join(' · ');
}

/**
 * The questions a listing page answers, on the page and in its FAQPage markup.
 * They named only the default game of a host who lists three (2026-12-30). Each
 * answer uses only what the host listed; a fact nobody gave has no question.
 */
export function homeGameFaqs({ name, place, group }) {
  const games = listedGames(group);
  const tournaments = (group?.settings?.tournaments || []).map((row) => clean(row?.name)).filter(Boolean);
  const schedule = scheduleLabel(group);
  const buyIn = buyInLabel(group);
  const offered = [games.length && `Cash Games: ${games.join(', ')}.`, tournaments.length && `Tournaments: ${tournaments.join(', ')}.`]
    .filter(Boolean).join(' ');
  return [
    offered && {
      question: `What Poker Games And Stakes Are Played At ${name}?`,
      answer: `The Host Of ${name}${place ? ` In ${place}` : ''} Lists These Games. ${offered} Confirm What Is Running With The Host.`,
    },
    schedule && {
      question: `When Does ${name} Play?`,
      answer: `The Usual Schedule Is ${sentence(schedule)} Check The Upcoming Games On This Page For Confirmed Dates.`,
    },
    buyIn && {
      question: `What Is The Buy-In At ${name}?`,
      answer: `The Host Lists A Typical Cash Buy-In Of ${buyIn}. Confirm The Amount For Your Game With The Host.`,
    },
    {
      question: `How Do I Request A Seat At ${name}?`,
      answer: 'Sign In To Your Free Smarter.Poker Account And Use The Request Seat Or Follow Controls On This Page. Hosts Review Seat Requests Directly And Share Confirmed Table Details With Approved Players.',
    },
  ].filter(Boolean);
}
