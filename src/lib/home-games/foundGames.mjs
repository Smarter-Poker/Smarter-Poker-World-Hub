// A public game a person found on its organizer's own page: a bar league night, a
// lodge game, a senior center table, a public group. There is no calendar to collect,
// so the page is read by a person once and read again by recheckFoundGames after that.
// The phone and email here are ones a business or an organization publishes. A private
// host has neither: players and staff use the public page that host chose.
import { createHash } from 'node:crypto';
import { stateCode } from './adFacts.mjs';
import { PAGE_QUERY, checkedSource, readLeagueFeed, readSource } from './collectorSource.mjs';
import { stateFromZip } from '../playerSurvey/zipState.mjs';
import { knownTowns, milesBetweenTowns, milesToPoint, milesToTown, townKnown } from './geoDirectoryServer.mjs';
import { listingTextProblem } from './listingText.mjs';
import { locationProblem } from './memberPrivacy.mjs';
import { hasPlayLimit, PLAY_LIMIT_COLUMNS } from '../promoCampaigns/sendRules.mjs';
import { US_STATE_TIME_ZONES } from '../poker-near-me/pnmToday.mjs';

export const KINDS = Object.freeze({
  bar_league: 'Poker League', bar: 'Bar Poker Game', vfw: 'Lodge Poker Game', legion: 'Lodge Poker Game', elks: 'Lodge Poker Game',
  moose: 'Lodge Poker Game', eagles: 'Lodge Poker Game', kofc: 'Lodge Poker Game', senior: 'Senior Poker Club',
  community: 'Public Poker Game', charity: 'Charity Poker Event', home_group: 'Home Game Group', other_club: 'Public Poker Game',
});
// A league's own published office, used when a bar's page names no phone or email.
// Only a number the league prints as its contact goes here, with the page that prints it.
// A number seen on several bars of one league is staff's own phone and is never used.
export const LEAGUE_OFFICES = Object.freeze({
  freepokernetwork: { phone: '+17012939400', email: null, page: 'https://freepokernetwork.com/contact' },
  easternpokertour: { phone: '+14012430544', email: null, page: 'https://www.easternpokertour.com/_p/contact/default/' },
  prestigepokerleague: { phone: '+19138150060', email: null, page: 'https://prestigepoker.ning.com/' },
  madpoker: { phone: '+15038884977', email: null, page: 'http://www.madpoker.info/hire-us-.html' },
  missourilegendspokerleague: { phone: '+15735525082', email: null, page: 'http://missourilegendspokerleague.com/venues.html' },
  notquitevegas: { phone: null, email: 'info@notquitevegas.net', page: 'https://www.notquitevegas.net/contact' },
  globalpokerfederation: { phone: null, email: 'info@gpf.poker', page: 'https://www.gpf.poker/about/contact' },
  thegamblersleague: { phone: null, email: 'thegamblersleaguetn@gmail.com', page: 'https://www.thegamblersleague.com/' },
  shenanigansevents: { phone: null, email: 'shenanigansevents25@gmail.com', page: 'https://www.shenanigansevents.com/contact-us' },
  btownpokerleague: { phone: null, email: 'btownpokerleague@gmail.com', page: 'https://btownpokerleague.com/contact-us/' },
  dreamdealers: { phone: '+14802362237', email: 'info@dreamdealers.com', page: 'https://dreamdealers.com/contact/' },
  allinatlanta: { phone: '+14707134604', email: 'infoallinatlanta@gmail.com', page: 'https://allinatlanta.com/about/' },
  chipandachairpoker: { phone: '+13212715744', email: null, page: 'https://chipchairpoker.com/contact-us-2/' },
  elitecardplayers: { phone: '+16239805508', email: null, page: 'https://elitecardplayers.com/' },
  rocknrollpokerleague: { phone: '+17327688007', email: 'info@rnrpokerleague.com', page: 'https://rnrpokerleague.com/contactus' },
});
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const RATES = ['weekly', 'biweekly', 'monthly'];
const WEEKS = ['1st', '2nd', '3rd', '4th', '5th', 'Last'];
const dayIn = (name) => DAYS.find((day) => RegExp(`, (?:[\\w ]+ )?${day}\\b`).test(name));
const GAMES = ['NLH', 'PLO', 'PLO5', 'PLO8', 'Big O', 'Stud', 'Mixed'];
const LIFE = 30 * 86400000;
// Marks a night the daily schedule reader added, which no person has looked at.
export const FOUND_BY_SCHEDULE = 'Printed On A Public League Schedule. Facts Only: Who, Where, Day And Time. No Written Permission On File.';
// Pages that many organizers share. The website's name says nothing about whose page it is.
export const SHARED_PAGES = /(?:^|\.)(?:facebook|fb|instagram|meetup|eventbrite|linktr|x|twitter|nextdoor|craigslist|yelp|pokerdiy|google|wixsite|squarespace|discord|reddit|tiktok|youtube)\.(?:com|ee|gg)$/i;
// Cards played in a licensed room belong in the room directory, not here.
const CARD_ROOM = /\b(?:casinos?|card ?rooms?|card ?houses?|poker ?rooms?)\b/i;

const text = (value) => (typeof value === 'string' ? value.normalize('NFKC').replace(/’/g, "'").replace(/\s+/g, ' ').trim() : '');
const secure = (value, max) => {
  const raw = text(value).replace(/^http:/i, 'https:');
  if (!raw || raw.length > max || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === 'https:' && !url.username && !url.password && /\.[a-z]{2,}$/i.test(url.hostname) && !locationProblem(raw) ? url.href : null;
};
export function usPhone(value) {
  const digits = text(value).replace(/(?:ext|x)\.? ?\d+$/i, '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? '+1' + digits : null;
}
const clock = (time) => `${Number(time.slice(0, 2)) % 12 || 12}${time.slice(2)} ${time < '12' ? 'AM' : 'PM'}`;
const bareName = (name) => name.replace(/\s*\([^()]*\)/g, '').trim();
const letters = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
// "Derby City Pizza - Valley Station" and "Valley Station - Derby City Pizza" are one bar.
const sameWords = (a, b) => letters(a) === letters(b) || [a, b].map((name) => (name.toLowerCase().match(/[a-z0-9]+/g) || []).sort().join(' ')).every((words, _, [first]) => words === first);
// The logos of organizers whose public nights we list, saved from each organizer's own
// website or its league page on Bar Poker Open and looked at one by one (2027-01-01). They
// are one picture, public/images/home-games/organizer-logos.webp, five to a row in this
// order, because the site's upload is near its file limit. Add a name and a cell together.
//
// Left out on purpose: the emblems of the American Legion and the VFW, whose use without
// permission federal law restricts, the Elks emblem, and city and county seals. A listing
// with no logo simply has none.
export const ORGANIZER_LOGOS = Object.freeze([
  'brainerdlakesareapokerleague',
  'clancysirishsportspub',
  'deepstackspokerleague',
  'downtothefeltamateurpokerleague', // down-to-the-felt
  'downersgroveparkdistrict',
  'easternpokertour',
  'freepokernetwork',
  'grinderspokertour',
  'thehistoriclobotheater', // historic-lobo-theater
  'kbkingspoker', // kb-kings-poker-company
  'kirbysbeerstore',
  'kontenderspokerusa',
  'newyorkfreepoker',
  'nolimitnewyork',
  'nolimitpubpokertour',
  'ontiltpokerutah',
  'overthetoppokerleague',
  'pikespeakpoker',
  'riverchasers',
  'rocknrollpokerleague',
  'rockymountainpokervenues',
  'silverton50center', // silverton-senior-center
  'str8luckpokerleague',
  'sunshinepokerleague',
  'wickhamparkseniorcenter',
  'allinpokerleague',
  'meetinghousetavern',
  'niteowlpoker',
  'worldtavernpoker',
  'ahlpoker',
  'interstatepokerclub',
  'highstaxpoker',
  'notquitevegas',
  'missourilegendspokerleague',
  'globalpokerfederation',
  'shenanigansevents',
  'thegamblersleague',
  'prestigepokerleague',
  'freerollatlanta',
  'pubpokerchampionship',
  'allinatlanta',
  'btownpokerleague',
  'chipandachairpoker',
  'elitecardplayers',
  'dreamdealers',
  'beermetaproom',
  'everybodyspokerleague',
  'pocketeightspoker',
]);

/** Which cell of the picture holds the organizer's logo, or null. "(RnR)" and the like are not part of a name. */
export function organizerLogo(organizer) {
  const cell = ORGANIZER_LOGOS.indexOf(letters(bareName(String(organizer || ''))));
  return cell < 0 ? null : cell;
}

/** Whose phone rings: the bar that hosts the game, or an office that runs many. */
export function whosePhone({ kind, phone }, name) {
  if (Object.values(LEAGUE_OFFICES).some((office) => office.phone === phone)) return 'League';
  if (kind === 'bar' || (kind === 'bar_league' && / At /.test(name))) return 'Bar';
  if (kind === 'bar_league') return 'League';
  return { vfw: 'Lodge', legion: 'Lodge', elks: 'Lodge', moose: 'Lodge', eagles: 'Lodge', kofc: 'Lodge', senior: 'Center' }[kind] || 'Organizer';
}

/** "League At Bar", or one name when a lodge or center hosts its own game. */
function hostLabel(organizer, venue) {
  const host = bareName(organizer) || organizer;
  const place = bareName(venue);
  if (!place || letters(host).includes(letters(place))) return host;
  return letters(place).includes(letters(host)) ? place : `${host} At ${place}`;
}

/** One found game as a source, its contact and its listing, or { error } in plain words. */
export function foundGame(input, actor, now = new Date()) {
  const kind = text(input?.kind);
  const organizer = text(input?.organizer);
  const venue = text(input?.venue_name);
  const city = text(input?.city);
  const state = stateCode(text(input?.state)) || '';
  const day = text(input?.day);
  const time = text(input?.time);
  const rate = text(input?.rate);
  // "2nd And 4th" is one game that meets twice a month.
  const weeks = rate === 'monthly' ? text(input?.which_week).split(/,| and /i).filter(Boolean)
    .map((part) => WEEKS.find((name) => name.toLowerCase() === part.trim().toLowerCase())) : [];
  const week = weeks.every(Boolean) ? weeks.join(' And ') : '';
  if (weeks.length && !week) return { error: 'Write The Week As 1st, 2nd, 3rd, 4th, 5th Or Last' };
  const game = text(input?.game);
  const cost = text(input?.cost);
  if (!Object.hasOwn(KINDS, kind)) return { error: 'Choose What Kind Of Game This Is' };
  if (organizer.length < 3 || organizer.length > 80 || venue.length > 60) return { error: 'Check The Organizer And Venue Names' };
  const home = kind === 'home_group';
  // A group may meet on no fixed day. Anything else without one is not a game a player can go to.
  if (!home && (!DAYS.includes(day) || !RATES.includes(rate))) return { error: 'Choose The Day And How Often' };
  if ((day && !DAYS.includes(day)) || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || (rate && !RATES.includes(rate))) return { error: 'Check The Day, Time And How Often' };
  const written = [organizer, home ? '' : venue, cost].join(' ');
  if (CARD_ROOM.test(written)) return { error: 'Casinos And Card Rooms Belong In The Room Directory' };
  const problem = listingTextProblem(written) || locationProblem(written);
  if (problem) return { error: problem };
  if (/@|https?:|www\.|(?:\d[\s().-]*){10,}/i.test(written)) return { error: 'Leave Links, Emails And Phone Numbers Out Of The Names' };

  const pageUrl = secure(input?.url, 500);
  const proof = secure(input?.contact_proof, 500) || pageUrl;
  if (!pageUrl) return { error: 'The Page Must Be A Public HTTPS Address' };
  const email = text(input?.email).toLowerCase() || null;
  const phone = text(input?.phone) ? usPhone(input.phone) : null;
  if (home && (email || text(input?.phone))) return { error: 'A Private Host Is Reached Through Their Public Page Only' };
  if (email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) return { error: 'Check The Email' };
  if (text(input?.phone) && !phone) return { error: 'Check The Phone Number' };

  const office = !home && !phone && !email ? LEAGUE_OFFICES[letters(bareName(organizer))] : null;

  // The registry keeps a page's address without its query, so none can carry a token.
  // A league's own page number stays: without it every bar is the same empty page.
  const bare = new URL(pageUrl);
  bare.hash = '';
  if (!PAGE_QUERY.test(bare.search)) bare.search = '';
  let source;
  try {
    new Intl.DateTimeFormat('en', { timeZone: text(input?.timezone) || '-' });
    source = checkedSource({ url: bare.href, format: 'html', city, state, country: 'US', timezone: text(input.timezone) });
  } catch { return { error: 'Check The Page Address, City, State And Time Zone' }; }

  const checked = now.toISOString().slice(0, 10);
  const when = [week, day, time && clock(time)].filter(Boolean).join(' ');
  const label = hostLabel(organizer, home ? '' : venue);
  const name = [/poker|hold'?em/i.test(label) ? label : `${label} Poker`, when].filter(Boolean).join(', ');
  return {
    source: { ...source, read_by: 'person', created_by: actor, accepted: 1, rejected: 0, last_run: now.toISOString(),
      permission: input.permission === FOUND_BY_SCHEDULE ? FOUND_BY_SCHEDULE : `Public Page Read By A Person ${checked}. Facts Only: Who, Where, Day And Time. No Written Permission On File.` },
    contact: { organizer, kind, phone: phone || office?.phone || null, email: email || office?.email || null,
      contact_url: secure(input?.contact_url, 500) || pageUrl, proof_url: office?.page || proof, checked_on: checked,
      ...(!home && input.permission === FOUND_BY_SCHEDULE && STREET.test(input.address || '') && { address: input.address }) },
    listing: {
      name, city, state, country: 'US', game_type: GAMES.includes(game) ? game : null, stakes: cost && cost.length <= 40 ? cost : null,
      frequency: day ? rate || null : null, starts_at: null, expires_at: new Date(now.getTime() + LIFE).toISOString(),
      fingerprint: createHash('sha256').update(JSON.stringify(['found', 'us', state, city, organizer, home ? '' : venue, day, time, ...(week ? [week] : [])].map((v) => v.toLowerCase()))).digest('hex'),
    },
  };
}

/** The clock a listing keeps: its page's, or its own state's when the page covers several states. */
export function zoneOf(row) {
  const source = [row.pnm_game_sources].flat()[0];
  return source?.timezone && (!source.state || source.state === row.state) ? source.timezone : US_STATE_TIME_ZONES[row.state] || source?.timezone;
}

const NEIGHBORS = 30;
/** Saves one found game for review. The same page may carry several nights. */
export async function addFoundGame(db, input, actor, now = new Date()) {
  const made = foundGame(input, actor, now);
  if (made.error) return made;
  const { data: twin, error: lookup } = await db.from('pnm_game_imports').select('id').eq('fingerprint', made.listing.fingerprint).maybeSingle();
  if (lookup) throw lookup;
  if (twin) return { error: 'This Game Is Already Listed Or Was Taken Down' };
  // Two pages may print one bar under neighboring towns. A chain's second bar needs its own name.
  const { data: others, error: unread } = await db.from('pnm_game_imports').select('id,name,city,status,pnm_game_contacts(phone,address)').eq('state', made.listing.state)
    .in('status', ['published', 'review', 'suppressed']).limit(1000);
  if (unread) throw unread;
  const same = others.find((row) => sameWords(row.name, made.listing.name) && !(milesBetweenTowns(made.listing.state, row.city, made.listing.city) > NEIGHBORS));
  if (same) return { error: `This Night Is Already Listed In ${same.city}. If It Is A Second Location, Put Its Neighborhood In The Venue Name` };
  // A host and a league may each print one bar's night. One bar cannot run two games at one hour.
  const [night, start, own] = [dayIn(made.listing.name), startIn(made.listing.name), made.contact];
  const office = Object.values(LEAGUE_OFFICES).some(({ phone }) => phone === own.phone);
  const double = night && others.find((row) => row.status !== 'suppressed' && dayIn(row.name) === night && (!start || !startIn(row.name) || startIn(row.name) === start)
    && [row.pnm_game_contacts].flat().some((there) => there && (own.address && there.address ? door(there.address) === door(own.address) : own.phone && !office && there.phone === own.phone)));
  if (double) return { error: `This Bar Already Has That Night: ${double.name}` };
  const { data: known, error: read } = await db.from('pnm_game_sources').select('id,read_by,state,timezone').eq('url', made.source.url).maybeSingle();
  if (read) throw read;
  if (known && known.read_by !== 'person') return { error: 'This Page Is Already Collected As A Feed' };
  // One page keeps one clock. Ten Indianapolis nights saved on a Minnesota page ran an hour late.
  const hours = (timeZone) => new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', day: 'numeric' }).format(now);
  if (known && hours(zoneOf({ state: made.listing.state, pnm_game_sources: known })) !== hours(made.source.timezone)) return { error: "This Page Is Saved On Another Clock. Use The Bar's Own Page" };
  let id = known?.id;
  if (!id) {
    const { data, error } = await db.from('pnm_game_sources').insert(made.source).select('id').maybeSingle();
    if (error || !data) throw error || Error('Source Not Saved');
    id = data.id;
  }
  const { data: listing, error: failure } = await db.from('pnm_game_imports').insert({ ...made.listing, source_id: id }).select('id').maybeSingle();
  if (failure || !listing) throw failure || Error('Listing Not Saved');
  // An organizer that asked us to take its logo down is not given it back by its next bar.
  const { data: asked, error: unasked } = await db.from('pnm_game_contacts').select('listing_id').eq('organizer', made.contact.organizer).eq('logo_hidden', true).limit(1);
  if (unasked) throw unasked;
  const { error: unsaved } = await db.from('pnm_game_contacts').insert({ ...made.contact, listing_id: listing.id, ...(asked.length && { logo_hidden: true }) });
  if (unsaved) throw unsaved;
  return { id: listing.id };
}

const visible = (html) => html.replace(/<(script|style)\b[\s\S]*?(?:<\/\1>|$)/gi, ' ').replace(/<[^<>]*>/g, ' ')
  .replace(/&#(\d{2,5});/g, (_, code) => (code < 32 ? ' ' : String.fromCharCode(code))).replace(/&#x([\da-f]{2,4});/gi, (_, code) => (parseInt(code, 16) < 32 ? ' ' : String.fromCharCode(parseInt(code, 16)))).replace(/&rsquo;|[‘’]/gi, "'").replace(/[\u200b-\u200d\ufeff]/g, '');
const PLAIN = /^(?:the|a|an|at|of|and|bar|grill|pub|club|sports|restaurant|lounge|tavern|league|free|poker|network|post|lodge|american|center|senior)$/i;
// Free Poker Network draws its week in the browser from data inside the page, so the words a
// reader sees name no day. 115 good nights would have ended on January 31, 2027 over that.
// Leagues that stopped stay in the same data without a season, so only a running one counts.
// One it switched off keeps its season too, and says so before its week. With all of them off, no day is left.
const weekInData = (html) => {
  const data = html.replaceAll('\\', '');
  const leagues = [...data.matchAll(/"schedule":\[((?:\{"day":"\w+day","times":\[[^\]]*\]\},?)+)\],"current_data":\{"current_season":("|null)/g)].filter(([, , season]) => season === '"');
  const on = leagues.filter((one) => !data.slice(data.lastIndexOf('"is_active":', one.index)).startsWith('"is_active":false'));
  return leagues.length ? new Set(on.flatMap(([, week]) => [...week.matchAll(/"day":"(\w+day)"/g)].map(([, day]) => day))) : null;
};
/**
 * True when the page still speaks of poker and of this game's own place and day, false when it
 * prints its days and this one is not among them, and null when it prints no day at all. A page
 * that names no day cannot say that one ended.
 */
export function stillAdvertised(html, name, address = null) {
  const words = visible(html);
  const data = weekInData(html);
  if (!data && !DAYS.some((one) => words.toLowerCase().includes(one.toLowerCase()))) return null;
  const day = dayIn(name);
  // A league page lists many bars. One that left must not stay because another plays that day.
  const place = / At (.+?)(?: Poker)?(?:, |$)/.exec(name)?.[1] || '';
  const mark = place.split(/[^A-Za-z0-9']+/).find((word) => word.length > 2 && !PLAIN.test(word));
  // A bar renamed on the page is the same bar at the same door.
  const spot = /^\d+ \S+/.exec(address || '')?.[0];
  return (!mark || letters(words).includes(letters(mark)) || Boolean(spot && words.includes(spot))) && /\b(?:poker|hold[\s'-]{0,2}em|omaha)\b/i.test(words)
    && (!day || (data ? data.has(day) : RegExp(`\\b(?:${day}s?|${day.slice(0, 3)}s?)\\b`, 'i').test(words)));
}

const NIGHT = new RegExp(`, (?:((?:${WEEKS.join('|')})(?: And (?:${WEEKS.join('|')}))*) )?(${DAYS.join('|')})(?: (\\d{1,2}):(\\d\\d) (AM|PM))?$`);
const LATE = 180; // Minutes a game is still worth driving to after it starts.
const DATE = 86400000;
/**
 * The next time a listed night meets, in its own town's clock: { date, days, time, sure }, or
 * null when its name holds no night. `sure` is false when we do not know which week it meets.
 * A date in `closed` is skipped, and the first one skipped is given back as `off`.
 */
export function nextNight({ name, frequency, timezone, closed = [] }, now = new Date()) {
  const [, weeks, day, hour, minute, half] = NIGHT.exec(name || '') || [];
  if (!day) return null;
  const local = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone || 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(now).map(({ type, value }) => [type, Number(value)]));
  const today = Date.UTC(local.year, local.month - 1, local.day);
  const starts = hour ? (Number(hour) % 12 + (half === 'PM' ? 12 : 0)) * 60 + Number(minute) : null;
  const time = hour ? `${hour}:${minute} ${half}` : null;
  const sure = weeks ? true : !['biweekly', 'monthly'].includes(frequency);
  let off = null;
  for (let days = 0; days < 70; days += 1) {
    const at = new Date(today + days * DATE);
    if (DAYS[(at.getUTCDay() + 6) % 7] !== day) continue;
    if (!days && starts !== null && local.hour * 60 + local.minute > starts + LATE) continue;
    const last = new Date(at.getTime() + 7 * DATE).getUTCMonth() !== at.getUTCMonth();
    if (weeks && !weeks.split(' And ').some((week) => (week === 'Last' ? last : Number(week[0]) === Math.ceil(at.getUTCDate() / 7)))) continue;
    const date = at.toISOString().slice(0, 10);
    if (closed.includes(date)) { off ||= { date, days }; continue; }
    return { date, days, time, starts, sure, ...(off && { off }) };
  }
  return null;
}
const localDay = (timezone, now) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'America/Chicago' }).format(now);
const localHour = (timezone, now) => Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone || 'America/Chicago', hourCycle: 'h23', hour: 'numeric' }).format(now));
/** The date this night last met, tonight included once it has started, or null. Nobody says a game ran before it did. */
export function lastNight(game, now = new Date(), back = 7) {
  const today = localDay(game.timezone, now);
  for (let ago = 0; ago <= back; ago += 1) {
    const date = new Date(Date.parse(today + 'T12:00:00Z') - ago * DATE).toISOString().slice(0, 10);
    const night = nextNight(game, new Date(date + 'T12:00:00Z'));
    if (night?.date === date && (ago || localHour(game.timezone, now) * 60 >= (night.starts ?? 1080))) return date;
  }
  return null;
}
/** "Tonight 7:00 PM", "Tomorrow", "Friday", "Jan 15", or the plain rule when the week is not known. */
export function nightLabel(night, name, frequency) {
  if (!night) return '';
  const rule = name.slice(name.lastIndexOf(', ') + 2);
  if (!night.sure) return `${rule}, ${frequency === 'monthly' ? 'Once A Month' : 'Every Other Week'}`;
  const at = new Date(night.date + 'T12:00:00Z');
  const day = night.days === 0 ? (night.starts !== null && night.starts < 1020 ? 'Today' : 'Tonight') : night.days === 1 ? 'Tomorrow'
    : night.days < 7 ? at.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
      : at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return [day, night.time].filter(Boolean).join(' ');
}

/** "No Game Tonight", for the next date a league says it is not playing. */
export function offLabel(night) {
  if (!night?.off) return '';
  const { date, days } = night.off;
  return 'No Game ' + (days === 0 ? 'Tonight' : days === 1 ? 'Tomorrow' : new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }));
}
/** The dates of one listing its league called off, as the database joins them. */
export const closedDates = (row) => [row?.pnm_game_closures].flat().filter(Boolean).map((one) => one.off_on);

const ENDING_SOON = 10 * 86400000;
/** What players can see now, and what will leave the directory unless somebody confirms it. */
export async function publicGameFigures(db, now = new Date()) {
  const live = (fields) => db.from('pnm_game_imports').select(fields, { count: 'exact', head: true })
    .eq('status', 'published').eq('pnm_game_sources.enabled', true).gt('expires_at', now.toISOString());
  const answers = await Promise.all([
    live('id,pnm_game_sources!inner(enabled)'),
    live('id,pnm_game_sources!inner(enabled),pnm_game_contacts!inner(phone,email)').or('phone.not.is.null,email.not.is.null', { referencedTable: 'pnm_game_contacts' }),
    live('id,pnm_game_sources!inner(enabled)').lte('expires_at', new Date(now.getTime() + ENDING_SOON).toISOString()),
    db.from('pnm_game_imports').select('id', { count: 'exact', head: true }).eq('status', 'review').gt('expires_at', now.toISOString()),
    live('id,pnm_game_sources!inner(enabled),pnm_game_contacts!inner(other_phone)').not('pnm_game_contacts.other_phone', 'is', null),
  ]);
  const failed = answers.find(({ error, count }) => error || !Number.isInteger(count));
  if (failed) throw failed.error || Error('Public Games Unavailable');
  const [listed, reachable, ending, waiting, disagree] = answers.map(({ count }) => count);
  const week = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  let calls = 0;
  for (let start = 0, page; !page || page.length === 1000; start += 1000) {
    const { data: taps, error } = await db.from('pnm_game_taps').select('taps').eq('kind', 'call').gte('day', week).order('day').order('listing_id').range(start, start + 999);
    if (error || !Array.isArray(taps)) throw error || Error('Public Games Unavailable');
    page = taps;
    calls += page.reduce((sum, row) => sum + row.taps, 0);
  }
  return { listed, reachable, ending, waiting, disagree, calls };
}

// Leagues whose nights another public site prints week by week, with each bar's street. The No
// Limit site and Meetup refuse a robot, so without this their games would all end on one day.
const BPO = 'https://barpokeropen.com/leagues/';
const regions = (league, ...names) => (names.length ? names.map((name) => `${BPO}${league}/${name}`) : [BPO + league]);
export const LEAGUE_SCHEDULES = Object.freeze({
  'No Limit Pub Poker Tour': regions('no-limit-pub-poker-tour', 'primary', 'south-west-florida', 'jacksonville-florida'),
  'No Limit New York': regions('no-limit-new-york'),
  'DeepStacks Poker League': regions('deepstacks-poker-league', 'region-1', 'region-2', 'region-3'),
  'Eastern Poker Tour': regions('eastern-poker-tour'),
  'Pikes Peak Poker': regions('pikes-peak-poker'),
  'Over The Top Poker League': regions('over-the-top-poker-league'),
  'Sunshine Poker League': regions('sunshine-poker-league'),
  'Grinders Poker Tour': regions('grinders-poker-tour'),
  'On Tilt Poker Utah': regions('on-tilt-poker-utah'),
  'One Time Poker Tour': regions('one-time-poker-tour'),
  'Str8 Luck Poker League': regions('str8-luck-poker-league'),
  'New York Free Poker': regions('new-york-free-poker'),
  Riverchasers: regions('riverchasers'),
  'KB Kings Poker': regions('kb-kings-poker-company'),
  'Gorilla Games': regions('gorilla-games'),
  'KOntenders Poker USA': regions('kontenders-poker-usa', 'austin', 'san-antonio', 'houston', 'dallas-fort-worth', 'temple-tx', 'charlotte', 'raleigh-durham', 'sandhills-nc'),
});
const core = (words) => words.split(/[^A-Za-z0-9']+/).filter((word) => !PLAIN.test(word)).map(letters).join('');
const LAST_WEEK = 7 * 86400000, THREE_WEEKS = 21 * 86400000;
const STREET = /^(\d[^,]{2,60}(?:, (?:#|(?:Suite|Ste|Unit|Bldg)(?![a-z])) ?[\w-]+)?),{1,2} ([A-Z][A-Za-z.' -]{1,40}), ([A-Z]{2}) (\d{5})$/;
const DAY_NOTE = /\s*[-–]\s*(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\s*$/i;
/** The bar, town and street of one schedule row, when it prints all three. */
function rowPlace(cells) {
  const [, , venue, town] = [...cells.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => visible(cell).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim());
  const link = /maps\/place\/([^"'<>]{5,300})/.exec(cells)?.[1];
  const [, city, state] = /^(.{2,40}), ([A-Z]{2})$/.exec(town || '') || [];
  if (!venue || !city || !link) return null;
  let printed = '';
  try { printed = decodeURIComponent(link.replaceAll('+', ' ')).trim(); } catch { /* No street then. */ }
  const street = STREET.exec(printed);
  return { venue: bareName(venue).replace(DAY_NOTE, '').trim(), city, state, address: street && street[3] === state ? `${street[1]}, ${street[2]}, ${street[3]} ${street[4]}` : null };
}
/** The dated nights a schedule page prints: [{ day, words, time, date, venue, city, state, address }]. Old results stay on the same page, so the date must be near and fall on its weekday. */
export function scheduleNights(html, now) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, cells]) => {
    const row = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]* (\d{1,2})\/(\d{1,2}) (\d{1,2}:\d\d [ap]m) (.+)$/i.exec(visible(cells).replace(/&amp;/g, ' ').replace(/\s+/g, ' ').trim());
    if (!row) return [];
    const day = DAYS.find((name) => name.startsWith(row[1]));
    const year = new Date(now).getUTCFullYear();
    const near = [year - 1, year, year + 1].map((y) => Date.UTC(y, row[2] - 1, row[3])).find((at) => at > now - LAST_WEEK && at < now + THREE_WEEKS);
    return near && DAYS[(new Date(near).getUTCDay() + 6) % 7] === day
      ? [{ day, words: row[5], time: row[4].toUpperCase(), date: new Date(near).toISOString().slice(0, 10), ...rowPlace(cells) }] : [];
  });
}
const startIn = (name) => / (\d{1,2}:\d\d [AP]M)$/.exec(name)?.[1];
/** True when a schedule prints this listing's bar on its day. Towns are spelled more than one way, so the bar's own name counts first. */
export function onSchedule(nights, { name, city, state }) {
  const place = / At (.+?)(?: Poker)?(?:, |$)/.exec(name)?.[1];
  const day = dayIn(name);
  if (!place || !day) return false;
  const whole = core(place);
  const mark = letters(place.split(/[^A-Za-z0-9']+/).find((word) => word.length > 2 && !PLAIN.test(word)) || '');
  const town = letters(city.split(' ')[0]);
  // An "Eagles Lodge" in one town says nothing about the one in the next, where a page prints every town.
  return nights.some((night) => night.day === day && (!state || !night.state || night.state === state) && (!night.exact || letters(night.city) === letters(city)) && ((night.venue && letters(night.venue) === letters(place) && letters(night.city || '').startsWith(town)) || (whole.length > 3 && core(night.words).includes(whole))
    || (mark && town && night.words.split(/[\s,]+/).some((word) => letters(word) === mark) && letters(night.words).includes(town))));
}
const WEEKDAY_TAIL = /[\s.–-]*\b(?:(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?|sun)(?:day)?'?s?\.?|nooner|day(?: games)?)$/i;
// A bar whose trade is adult entertainment is not listed beside lodges and senior centers.
const ADULT = /\b(?:men'?s club|gentlem[ae]n'?s'? club|cabaret|treasure club|pin ups|bucks wild|adult)\b/i;
/** "Crofton Cantina Wednesday" and "Crofton Cantina Saturday" are one bar. "TGI Friday's" keeps its name. */
export function tidyBar(name) {
  let bar = bareName(text(name).replace(/\s*-+>.*$/, '')).replace(/\s(?:RW|FM|R)$/, '').replace(/ -(?=\w)/g, ' - ').replace(/ @ /g, ' At ');
  for (let cut; (cut = bar.replace(WEEKDAY_TAIL, '').trim()) !== bar && letters(cut).length > 4;) bar = cut;
  return ADULT.test(bar) ? '' : bar;
}
/** "12 Main St, Ste 4, Town, ST 12345", or null when a league prints no street. */
function feedStreet({ street, more, city, state, zip }) {
  // Some bars type the town again after the street, "565 S, Jefferson St", or a bare unit "C-11".
  const line1 = text(street).replace(RegExp(`,\\s*${city.replace(/[^\w\s]/g, '\\$&')}\\b.*$`, 'i'), '').replace(/\b([NSEW]), /g, '$1 ').replace(/~/g, '');
  const unit = text(more);
  const whole = [line1, /^[A-Z]?-?\d*$/i.test(unit) && unit ? 'Unit ' + unit : unit].filter(Boolean).join(', ').replace(/\b(Ste|Suite|Unit)(?![a-z])\.? ?#?/gi, (_, word) => word + ' ').replace(/([^,]) (#|(?:Suite|Ste|Unit)(?![a-z])) ?(?=[\w-]+$)/i, '$1, $2 ').replace(/[.,\s]+$/, '').replace(/\s+/g, ' ');
  const line = `${whole}, ${city}, ${state} ${zip}`;
  return STREET.test(line) ? line : null;
}
const OFFSETS = { 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles' };
// States that keep two clocks, where the league's own word is better than the usual one.
const TWO_CLOCKS = /^(?:AL|FL|ID|IN|KS|KY|MI|ND|NE|OR|SD|TN|TX)$/;
// These clocks change inside the state, and a league typed the wrong one for four of its bars. A ZIP
// settles it everywhere but Tennessee's 373, which has towns on both sides, and Indiana's 475 and 479.
const zipClock = (state, zip) => (state === 'TN' ? /^37[46-9]/.test(zip) ? 'America/New_York' : /^373/.test(zip) ? null : 'America/Chicago'
  : state === 'IN' && /^(?:46[34]|47[67])/.test(zip) ? 'America/Chicago' : null);
// The page of one bar as lines of text, for the leagues that print a street and a phone only there.
const lines = (html) => visible(html.replace(/<(?:br|\/p|\/div|\/td|\/tr|\/h\d|\/a|\/li)\b[^<>]*>/gi, '\n')).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').split('\n').map(text).filter(Boolean);
// A league that files a bar under its weekday runs it every week.
const NAMES_DAY = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b/i;
/** One bar and one start of a feed as the night a schedule page would print, or nothing. */
function feedNight({ bar, day, date, at, city, state, timezone, phone, ...place }) {
  const venue = tidyBar(bar);
  const typed = text(city).replace(/^N\. /, 'North ');
  const town = /^[a-z]/.test(typed) || typed === typed.toUpperCase() ? typed.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) : typed;
  const time = /^([01]\d|2[0-3]):[0-5]\d/.exec(at || '')?.[0];
  if (!venue || !town || !state || !time || !DAYS.includes(day)) return [];
  return [{ day, date, time: clock(time), venue, words: `${venue} ${town}`, city: town, state, phone: usPhone(phone), address: feedStreet({ ...place, city: town, state }),
    ...(place.several && { several: true }), ...(place.weekly && { weekly: true }), ...(place.off && { off: true }), ...(place.detail && { detail: place.detail }), ...(place.street && !place.zip && { street: text(place.street) }), timezone: zipClock(state, place.zip) || (TWO_CLOCKS.test(state) && OFFSETS[timezone] ? OFFSETS[timezone] : US_STATE_TIME_ZONES[state]) }];
}
const dayOf = (date) => DAYS[(new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7];
/**
 * A page that prints its week under the names of the days, as [day, line, up to four lines after
 * it that are still about that bar]. `bar` knows a line that names one. A list of single events
 * ends the week, and a line longer than any bar's is not read at all.
 */
function underDays(html, bar = () => false) {
  const heading = (line) => DAYS.find((day) => RegExp(`^${day}s?:?$`).test(line));
  let day = null;
  return lines(html).filter((line) => line.length < 300).flatMap((line, i, all) => {
    if (heading(line)) { day = heading(line); return []; }
    if (/^special(?:ty)? (?:games|events)\b/i.test(line)) day = null;
    const after = all.slice(i + 1, i + 5);
    const end = after.findIndex((next) => heading(next) || bar(next));
    return day ? [[day, line, ...(end < 0 ? after : after.slice(0, end))]] : [];
  });
}
const RNR_TOWNS = { '9060 W Commercial Blvd': 'Sunrise', '503 SW 2nd Ave': 'Fort Lauderdale', '4437 Lyons Rd Suite 101': 'Coconut Creek' };
const PRESTIGE_TOWNS = { pourhousebar: 'Shawnee', thesocialbargrill: 'Shawnee' };
const nextOn = (now, day) => Array.from({ length: 7 }, (_, i) => new Date(now + i * DATE).toISOString().slice(0, 10)).find((date) => dayOf(date) === day);
const HOLIDAYS = { 'christmas eve': '12-24', 'christmas day': '12-25', christmas: '12-25', "new year's eve": '12-31', "new year's day": '01-01', 'july 4th': '07-04', '4th of july': '07-04', 'independence day': '07-04', halloween: '10-31' };
/** The date in "No game on 12/15/26" or "No game on Christmas Day" when it is near, or null. */
export function calledOff(line, now) {
  const [, said] = /\bno (?:game|poker)s?(?: on| for)? ([^*.!]{3,30})/i.exec(line.replace(/[‘’]/g, "'")) || [];
  if (!said) return null;
  const [, month, date, year] = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*$/.exec(said) || [];
  const fixed = HOLIDAYS[said.trim().toLowerCase()];
  const part = fixed || (month && [month, date].map((one) => one.padStart(2, '0')).join('-'));
  if (!part) return null;
  const here = new Date(now).getUTCFullYear();
  const years = year ? [Number(year.slice(-2)) + 2000] : [here, here + 1];
  return years.map((one) => one + '-' + part).find((day) => { const at = Date.parse(day + 'T12:00:00Z'); return at > now - 2 * DATE && at < now + 45 * DATE; }) || null;
}
/** "7:00 PM", "7pm" or "Noon" as 19:00 and 12:00, or nothing. */
const at24 = (said) => {
  const [, hour, minute, half] = /^(\d{1,2})(?::(\d\d))? ?([ap])m$/i.exec(text(said).replace(/^noon$/i, '12pm')) || [];
  return hour && String(Number(hour) % 12 + (/p/i.test(half) ? 12 : 0)).padStart(2, '0') + ':' + (minute || '00');
};
const plain = (html) => text(visible(html || '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' '));
// West of these lines a state may keep another clock, so a bar there is confirmed and never added.
const SURE_EAST_OF = { ND: -101.5, SD: -100, NE: -100, KS: -100, TX: -104, KY: -86.1, IN: -86.3, MI: -87, FL: -84.5 };
const SPECIAL = /\b(?:monthly|quarterly|ladies|championship|finals?|q[1-4])\b/i;
/** The weekly nights of a league that keeps the WordPress events calendar. Its single events are left out. */
function calendarNights(body, state, zipped) {
  const { events, total_pages: pages } = JSON.parse(body);
  // More than one page would mean that some bars are missing from this one.
  if (!Array.isArray(events) || pages > 1) throw Error('The Calendar Changed');
  return events.flatMap((event) => {
    const title = plain(event.title), place = [event.venue].flat()[0] || {};
    if (SPECIAL.test(title) || event.status !== 'publish' || event.all_day) return [];
    const [, town, said] = /^\(([^()]+)\).* at (.+?)(?: \([^()]*\))? [–-] /i.exec(title) || [];
    const city = text(place.city) || town;
    const kept = plain(place.venue).replace(/ [–-] (.+)$/, (tail, last) => (last === city ? '' : tail));
    // The title often has the whole name, "The Berkeley Inn", and sometimes only half of one.
    const named = tidyBar(said || title);
    const date = String(event.start_date).slice(0, 10);
    return feedNight({ bar: !kept || letters(named).includes(letters(kept)) ? named : kept, day: dayOf(date), date, at: String(event.start_date).slice(11, 16), city, state, street: plain(place.address), phone: place.phone,
      ...(zipped && { zip: text(place.zip), detail: event.url }) });
  });
}
const twoWeeks = (site) => (now) => [0, 7].map((from) => `${site}/wp-json/tribe/events/v1/events?per_page=50&start_date=${[from, from + 6].map((days) => new Date(now + days * DATE).toISOString().slice(0, 10)).join('&end_date=')}`);
/**
 * Leagues that print every bar they run in one reading, with its street and its own phone.
 * The address of each is fixed here. A representative's private mailbox in the answer is never read.
 */
export const LEAGUE_FEEDS = Object.freeze({
  'World Tavern Poker': { page: 'https://worldtavernpoker.com/upcomingevents', format: 'json',
    urls: () => [1, 2, 3, 4, 5].map((page) => `https://worldtavernpoker.com/api/PlayerEvents/GetTournamentListForPlayer?Page=${page}&PageSize=250`),
    nights: (body) => JSON.parse(body).data.flatMap((row) => {
      const date = row.tournamentDate.slice(0, 10), zip = text(row.zipcode);
      const starts = [...new Set(row.tournamentList.map((one) => one.tournamentDateTime.slice(11, 16)))].sort();
      return starts.slice(0, 1).flatMap((at) => feedNight({ several: starts.length > 1, weekly: NAMES_DAY.test(row.tavernName || ''), bar: row.tavernName, day: dayOf(date), date, at,
        city: row.city, state: stateFromZip(zip), zip, street: row.address, phone: row.tavernPhone, timezone: row.timezone }));
    }) },
  'AHL Poker': { page: 'https://ahlpoker.com/calendar', format: 'json',
    urls: (now) => Array.from({ length: 7 }, (_, i) => 'https://ahlpoker.com/api/tournaments/date/' + new Date(now + (i + 1) * DATE).toISOString().slice(0, 10)),
    nights: (body, url) => JSON.parse(body).flatMap((row) => {
      const date = url.slice(-10), venue = row.venue || {};
      if (row.scheduleType !== 'weekly' || !row.isActive || row.isTestEvent || /qualified|coming soon/i.test(row.notes || '')) return [];
      const starts = [...new Set((row.sessions || []).filter((one) => one.isActive).map((one) => one.startTime))].sort();
      return starts.slice(0, 1).flatMap((at) => feedNight({ several: starts.length > 1, weekly: true, bar: venue.name, day: dayOf(date), date, at,
        city: venue.city, state: stateCode(text(venue.state)), zip: text(venue.zipCode), street: venue.streetAddress, more: venue.streetAddress2, phone: venue.phoneNumber }));
    }) },
  'Interstate Poker Club': { page: 'https://interstatepokerclub.com/LocationSearch.php', format: 'html',
    urls: () => DAYS.map((_, i) => 'https://interstatepokerclub.com/LocationSearch.php?day=' + i),
    nights: (body, _, now) => {
      const day = /\b(\w+day) Tournaments\b/.exec(body)?.[1];
      const date = Array.from({ length: 7 }, (__, i) => new Date(now + i * DATE).toISOString().slice(0, 10)).find((one) => dayOf(one) === day);
      return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, row]) => {
        const [, id, bar] = /LocationDetail\.php\?locid=(\d+)[^>]*>([^<]+)<\/a>/.exec(row) || [];
        const [, city] = /<td nowrap[^>]*>([A-Z][A-Za-z .'-]+)<\/td>/.exec(row) || [];
        const [, hour, minute, half] = />(\d{1,2}):(\d\d)([ap])m</.exec(row) || [];
        return bar && city && hour ? feedNight({ weekly: true, bar: bar.replace(/&amp;/g, '&').replace(/&#0?39;/g, "'"), day, date, at: String(Number(hour) % 12 + (half === 'p' ? 12 : 0)).padStart(2, '0') + ':' + minute, city, state: 'GA', detail: 'https://interstatepokerclub.com/LocationDetail.php?locid=' + id }) : [];
      });
    },
    place: (html) => {
      const print = lines(html);
      const at = print.findIndex((line) => /, GA \d{5}$/.test(line));
      const [, city, zip] = /^(.+), GA (\d{5})$/.exec(print[at] || '') || [];
      return { street: print[at - 1], city, state: 'GA', zip, phone: print[at + 1] };
    } },
  'Global Poker Federation': { page: 'https://www.gpf.poker/events/calendar', format: 'json',
    urls: (now) => ['https://www.gpf.poker/v1/game/list/0/0/0/' + [1, 8].map((days) => new Date(now + days * DATE).toISOString().slice(0, 10)).join('/')],
    // Its own site names 1 a weekly night and 5 an Omaha one. The others are satellites and finals.
    nights: (body) => JSON.parse(body).rows.filter((row) => typeof row.gameAt === 'string' && [1, 5].includes(row.eventType)).flatMap((row) => feedNight({ off: Boolean(row.canceled), weekly: / \(\w+days\b/.test(row.eventName || ''), bar: row.venueName, day: dayOf(row.gameAt.slice(0, 10)), date: row.gameAt.slice(0, 10),
      at: row.gameAt.slice(11, 16), city: row.venueCity, state: stateCode(text(row.venueState)), street: row.venueAddress })) },
  // One page prints the week and another the bars, so they are read as one. Only a bar's name, street and start are taken: players' names stand beside them.
  'Rock N Roll Poker League': { page: 'https://rnrpokerleague.com/events', format: 'html', also: 'https://rnrpokerleague.com/venues',
    urls: () => ['https://rnrpokerleague.com/events'],
    nights: (body, _, now) => {
      const bars = new Map([...body.matchAll(/<a href="(\/[\w-]+)" title="([^"]+)"\s+class="locations-holder"[\s\S]{0,900}?<span>([^<]+)<\/span>/g)].map(([, slug, name, street]) => [slug, { name: text(visible(name)).replace(/&amp;/g, '&'), street: text(street) }]));
      if (!bars.size) throw Error('The Bar List Changed');
      return [...body.matchAll(/<h3>([^<]{3,40})<\/h3>\s*<a href="(\/[\w-]+)">[\s\S]{0,4000}?(\d{1,2}):(\d\d) ([ap])m - /g)].flatMap(([, when, slug, hour, minute, half]) => {
        const bar = bars.get(slug);
        const date = /^To(?:day|morrow)$/.test(when) ? new Date(Date.parse(new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })) + (when === 'Today' ? 0 : DATE)).toISOString().slice(0, 10) : new Date(when + ' 12:00 UTC').toISOString().slice(0, 10);
        // Three streets are printed without their town.
        const town = /(?: (Fort Lauderdale|Pompano Beach|Coconut Creek|Hollywood|Davie|Sunrise|Weston|Plantation|Oakland Park))$/.exec(bar?.street || '')?.[1] || RNR_TOWNS[bar?.street];
        return town ? feedNight({ weekly: NAMES_DAY.test(bar.name), bar: bar.name.replace(/ FTL$/, '').replace(RegExp(`(?: -)? ${town}\\b.*$`), ''), day: dayOf(date), date, at: String(Number(hour) % 12 + (half === 'p' ? 12 : 0)).padStart(2, '0') + ':' + minute, city: town, state: 'FL', street: bar.street.replace(RegExp(`(?: \\d{4})? ${town}$`), '') }) : [];
      });
    } },
  'Shenanigans Events': { page: 'https://www.shenanigansevents.com/events', format: 'html',
    urls: () => ['https://www.shenanigansevents.com/events'],
    nights: (body, _, now) => underDays(body, (line) => / @ \d/.test(line)).flatMap(([day, line, ...after]) => {
      const [, bar, hour, minute, half] = /^(?!\d+\/)(.+?) @ (\d{1,2})(?::(\d\d))? ?([ap])m$/i.exec(line) || [];
      const [, street, city] = after.map((next) => /^(\d.+?), ([A-Z][A-Za-z ]+), CA\b/.exec(next)).find(Boolean) || [];
      if (!bar || !city) return [];
      const night = { weekly: true, bar, day, at: String(Number(hour) % 12 + (/p/i.test(half) ? 12 : 0)).padStart(2, '0') + ':' + (minute || '00'), city, state: 'CA', street };
      // "*No game on 12/15/26*" and "*No game on Christmas Day*" stand under the bar they close.
      const gone = after.map((next) => calledOff(next, now)).find(Boolean);
      const next = nextOn(now, day);
      return [...feedNight({ ...night, date: next === gone ? new Date(Date.parse(next) + 7 * DATE).toISOString().slice(0, 10) : next }), ...(gone && dayOf(gone) === day ? feedNight({ ...night, date: gone, off: true }) : [])];
    }) },
  'MAD Poker': { page: 'http://www.madpoker.info/locations.html', format: 'html', keepOnly: true,
    urls: () => ['http://www.madpoker.info/locations.html'],
    nights: (body, _, now) => underDays(body, (line) => / starts at \d/.test(line)).flatMap(([day, line, ...after]) => {
      const [, bar, place] = /^(.+?) ?,? g ?ame starts at [\d: ]+\. ?(.+), OR$/.exec(line) || [];
      return bar && !/on hold/i.test(line + after.join(' ')) ? [{ exact: true, day, date: nextOn(now, day), venue: tidyBar(bar), words: bar + ' ' + place, // "8025 NE Sandy Blvd Portland" is printed without its comma.
        city: place.split(', ').pop().replace(/^\d.* (?:St|Ave|Blvd|Rd|Hwy|Dr|Ln|Way|Pkwy)\.? /, ''), state: 'OR' }] : [];
    }) },
  'Missouri Legends Poker League': { page: 'http://missourilegendspokerleague.com/venues.html', format: 'html', keepOnly: true,
    urls: () => ['http://missourilegendspokerleague.com/venues.html'],
    nights: (body, _, now) => underDays(body).flatMap(([day, bar, ...after]) => {
      const city = after.map((next) => /^(?:\d.*, )?([A-Z][A-Za-z. ]+?),? M[Oo]\b/.exec(next)?.[1]).find(Boolean);
      return city && !/^\d/.test(bar) ? [{ exact: true, day, date: nextOn(now, day), venue: tidyBar(bar), words: bar + ' ' + after.join(' '), city, state: 'MO' }] : [];
    }) },
  // One page prints the whole week. A night marked cancelled is off this week, so it waits.
  'High Stax Poker': { page: 'https://www.highstaxpoker.net/venues', format: 'html',
    urls: () => ['https://www.highstaxpoker.net/venues'],
    nights: (body, _, now) => {
      const week = Object.fromEntries(Array.from({ length: 7 }, (__, i) => new Date(now + i * DATE).toISOString().slice(0, 10)).map((date) => [dayOf(date), date]));
      return [...body.slice(body.indexOf('all-venues')).matchAll(/<a href="(\/venue\/\d+)">([\s\S]*?)<\/a>/g)].flatMap(([, path, row]) => {
        const [bar, day, region, city, start] = lines(row.replace(/<\/(?:strong|span)>/g, '<br>')).map((line) => line.replace(/&#39;/g, "'").replace(/ • /g, ' - ').replace(/'O'/g, 'O\''));
        const [, hour, minute, half] = /^(\d{1,2}):(\d\d) ([AP])M$/.exec(start || '') || [];
        const off = /data-cancelled="(\d)"/.exec(row)?.[1];
        if (!hour || !week[day] || !off) return [];
        const state = ['TX', 'NC'].includes(region) ? region : 'FL';
        return feedNight({ off: off !== '0', weekly: true, bar, day, date: week[day], at: String(Number(hour) % 12 + (half === 'P' ? 12 : 0)).padStart(2, '0') + ':' + minute, city, state,
          timezone: region === 'PCOLA' ? 'Central Standard Time' : 'Eastern Standard Time', detail: 'https://www.highstaxpoker.net' + path });
      });
    },
    place: (html) => {
      const [, street, city, state, zip] = /data-address="([^"]+), ([^",]+), ([A-Z]{2}) (\d{5})"/.exec(html) || [];
      return { street: street?.replace(/&#39;/g, "'").replace(/&amp;/g, '&'), city, state, zip };
    } },
  // Its own site draws from two lists: every bar with its town, and every night by date, fifty at a
  // time. Ten pages are two weeks. A bar's street with its ZIP and its phone stand on its own page.
  'Free Poker Network': { page: 'https://freepokernetwork.com/venues', format: 'json', also: 'https://freepokernetwork.com/api/v1/venues/map',
    urls: () => Array.from({ length: 10 }, (_, i) => `https://freepokernetwork.com/api/v1/upcoming-games?page=${i + 1}&per_page=50`),
    nights: (body) => {
      const [map, list] = body.split('\n').map((part) => JSON.parse(part).data);
      const bars = new Map(map.map((bar) => [bar.alias, bar]));
      if (!bars.size) throw Error('The Bar List Changed');
      // A weekly night is named by its own date. Playoffs and special events have a name.
      const weekly = list.items.filter((game) => /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \w{3} \d\d \d{4}$/.test(game.name) && bars.has(game.venue?.alias));
      const same = (game) => weekly.filter((one) => one.venue.alias === game.venue.alias && one.start_date === game.start_date).map((one) => one.start_time).sort();
      return weekly.filter((game, i) => weekly.findIndex((one) => one.venue.alias === game.venue.alias && one.start_date === game.start_date) === i).flatMap((game) => {
        const bar = bars.get(game.venue.alias), state = stateCode(text(bar.state)), starts = same(game);
        const edge = SURE_EAST_OF[state];
        return feedNight({ several: new Set(starts).size > 1, bar: bar.name, day: dayOf(game.start_date), date: game.start_date, at: starts[0], city: bar.city, state,
          ...((!edge || (bar.lng && Number(bar.lng) > edge)) && { detail: 'https://freepokernetwork.com/venues/' + bar.alias }) });
      });
    },
    place: (html) => {
      const [, street, city, state, zip] = lines(html).map((line) => /^(?:● ?)?(\d.*), ([^,]+), ([A-Za-z]{2,}), (\d{5})$/.exec(line)).find(Boolean) || [];
      // The league's own office number stands on every page.
      const phone = [...html.matchAll(/"tel:([\d() .+-]{10,16})"/g)].map(([, one]) => usPhone(one)).find((one) => one && one !== '+17012939400');
      return { street, city, state: stateCode(text(state)), zip, phone };
    } },
  'Not Quite Vegas': { page: 'https://www.notquitevegas.net/when', format: 'html',
    urls: () => ['https://www.notquitevegas.net/when'],
    nights: (body, _, now) => {
      const pages = new Map([...body.matchAll(/<a href="venues\/(\d+)"[^<>]*>([^<]+)<\/a>/g)].map(([, id, name]) => [plain(name), id]));
      let day = null;
      return lines(body).flatMap((line, i, all) => {
        if (DAYS.includes(line)) { day = line; return []; }
        const at = at24(line), id = pages.get(all[i - 1]);
        // "Cocoa/Port St. John" and "Cocoa Village" are both Cocoa.
        return day && at && id ? feedNight({ weekly: true, bar: all[i - 1], day, date: nextOn(now, day), at, city: (all[i + 1] || '').split('/')[0].replace(/ Village$/, ''), state: 'FL', detail: 'https://www.notquitevegas.net/venues/' + id }) : [];
      });
    },
    place: (html) => {
      const print = lines(html);
      const [, street, city, zip] = print.map((line) => /^(\d.*), ([A-Z][\w. ]+), FL (\d{5})$/.exec(line)).find(Boolean) || [];
      return { street, city, state: 'FL', zip, phone: print.find((line) => /^\(\d{3}\) \d{3}-\d{4}$/.test(line)) };
    } },
  'Rocky Mountain Poker Venues': { page: 'https://rockymountainpokervenues.com/calendar/', format: 'json', urls: twoWeeks('https://rockymountainpokervenues.com'), nights: (body) => calendarNights(body, 'CO', true) },
  // It typed a ZIP of the next county for one bar, so a street is completed from the map instead.
  'All In Poker League': { page: 'https://www.allinleaguepoker.com/events/list/', format: 'json', urls: twoWeeks('https://www.allinleaguepoker.com'), nights: (body) => calendarNights(body, 'GA', false) },
  // The names and numbers of its two hosts stand under the week and are never read.
  'The Gamblers League': { page: 'https://www.thegamblersleague.com/', format: 'html',
    urls: () => ['https://www.thegamblersleague.com/'],
    nights: (body, _, now) => {
      const row = (line) => /^- ?(\w+day)s - .*?\b1st game (\d{1,2}(?::\d\d)? ?[ap]m)(.*)$/i.exec(line);
      return lines(body).flatMap((line, i, all) => {
        const [, day, start, more] = row(line) || [];
        if (!day) return [];
        const bar = all.slice(0, i).reverse().find((one) => !row(one));
        const end = all.slice(i + 1, i + 9).find((one) => !row(one)) || '';
        const [, before, zip] = /^(\d.+), TN (\d{5})$/.exec(end) || [];
        if (!before) return [];
        // "555 South Lowry Street Smyrna" is printed without its comma.
        const cut = before.includes(', ') ? before.lastIndexOf(', ') : before.lastIndexOf(' ');
        return feedNight({ weekly: true, several: /2nd game/i.test(more), bar, day, date: nextOn(now, day), at: at24(start), city: before.slice(cut).replace(/^,? /, ''), state: 'TN', zip, street: before.slice(0, cut) });
      });
    } },
  'Freeroll Atlanta': { page: 'https://www.freerollatlanta.com/schedule-2/', format: 'html',
    urls: () => ['https://www.freerollatlanta.com/schedule-2/'],
    nights: (body, _, now) => body.split('<h2 class="fre-schedule-day">').slice(1).flatMap((part) => {
      const [, day, month, date] = /^(\w+day) (\d{1,2})\/(\d{1,2})</.exec(part) || [];
      const year = new Date(now).getUTCFullYear();
      const on = [year, year + 1].map((one) => new Date(Date.UTC(one, month - 1, date, 12))).find((one) => one > now - 2 * DATE && one < now + 21 * DATE)?.toISOString().slice(0, 10);
      if (!on || dayOf(on) !== day) return [];
      const rows = [...part.matchAll(/schedule-time">([^<]+)<\/span>\s*<span class="fre-schedule-venue">\s*<a href="(https:\/\/www\.freerollatlanta\.com\/venue\/[\w-]+\/)">([^<]+)<\/a>/g)];
      return rows.filter(([, , link], i) => rows.findIndex((row) => row[2] === link) === i).flatMap(([, start, link, bar]) => feedNight({ several: rows.filter((row) => row[2] === link).length > 1, bar: plain(bar), day, date: on, at: at24(start), city: 'Atlanta', state: 'GA', detail: link }));
    }),
    place: (html) => {
      const [, street, city, zip] = lines(html).map((line) => /^(\d.*), ([A-Z][\w. ]+), GA (\d{5})$/.exec(line)).find(Boolean) || [];
      return { street, city, state: 'GA', zip };
    } },
  'Down To The Felt Amateur Poker League': { page: 'https://apl.downtothefeltonline.com/pages/venues/index.cfm', format: 'html',
    urls: () => ['https://apl.downtothefeltonline.com/pages/venues/index.cfm'],
    nights: (body, _, now) => body.split(/<h2>\s*(?=\w+day\s*<)/).slice(1).flatMap((part) => {
      const day = /^\w+/.exec(part)[0];
      return [...part.matchAll(/<article class="venue-card">[\s\S]*?<\/article>/g)].flatMap(([card]) => {
        const [, id, bar] = /<h3>\s*<a href="\/pages\/venues\/profile\.cfm\?id=(\w{1,8})">([^<]+)</.exec(card) || [];
        const [, city, state] = /● ?(.+?) ?, ([A-Z]{2})$/.exec(plain(/<p class="venue-location">([\s\S]*?)<\/p>/.exec(card)?.[1])) || [];
        const start = /Start Time<\/span>\s*<strong>([^<]+)</.exec(card)?.[1];
        return id && city && /Weekly Tournament/.test(card) ? feedNight({ weekly: true, bar: plain(bar), day, date: nextOn(now, day), at: at24(start), city, state, detail: 'https://apl.downtothefeltonline.com/pages/venues/profile.cfm?id=' + id }) : [];
      });
    }),
    place: (html) => {
      const print = lines(html), at = print.indexOf('Address');
      const [, city, state, zip] = /^(.+?), ?([A-Z]{2}) (\d{5})$/.exec(print.slice(at + 2, at + 4).join(' ')) || [];
      return { street: print[at + 1], city, state, zip, phone: print[print.indexOf('Phone', at) + 1] };
    } },
  // It prints no morning or evening: its games start between one in the afternoon and ten at night.
  'Prestige Poker League': { page: 'https://prestigepoker.ning.com/', format: 'html',
    urls: () => ['https://prestigepoker.ning.com/'],
    nights: (body, _, now) => lines(body).flatMap((line, i, all) => {
      const [, day, name] = /^(\w+day)s: ?(.{3,60})$/.exec(line) || [];
      const [, first, second, place] = /^:? ?(\d{1,2}:\d\d) ?(?:& ?(\d{1,2}:\d\d))? (\d.+)$/.exec(all[i + 1] || '') || [];
      if (!DAYS.includes(day) || !first || !/^(?:[1-9]|10):/.test(first)) return [];
      // "CroninsBar&Grill" is typed without its spaces.
      const bar = name.replace(/([a-z])(?=[A-Z&])/g, '$1 ').replace(/&(?=\w)/g, '& ');
      const [, street, town] = /^(.+?)\.? ([A-Z][A-Za-z]+), ?KS$/.exec(place) || [];
      const city = town === 'OP' ? 'Overland Park' : town || PRESTIGE_TOWNS[letters(bar)];
      return city ? feedNight({ weekly: true, several: Boolean(second), bar, day, date: nextOn(now, day), at: at24(first + ' PM'), city, state: 'KS', street: street || place }) : [];
    }) },
  'Pub Poker Championship': { page: 'https://pubpokerchampionship.org/', format: 'html', also: 'https://pubpokerchampionship.org/index.php/home/locations/',
    urls: () => ['https://pubpokerchampionship.org/'],
    nights: (body, _, now) => {
      const print = lines(body);
      const bars = print.flatMap((line, i) => { const [, city, zip] = /^(.+), NC (\d{5})$/.exec(line) || []; return city ? [{ name: print[i - 2], street: print[i - 1], city, zip, phone: print[i + 1] }] : []; });
      if (!bars.length) throw Error('The Bar List Changed');
      return print.flatMap((line) => {
        const [, day, name, start] = /^(\w+day)s?: (.+?) [–-] (\d{1,2}:\d\d [AP]M)$/.exec(line) || [];
        // "Zee's" in the week is "Zee's Tavern" in the list of bars.
        const found = bars.filter((one) => letters(one.name || '').startsWith(letters(name || '-')));
        return DAYS.includes(day) && found.length === 1 ? feedNight({ weekly: true, bar: found[0].name, day, date: nextOn(now, day), at: at24(start), city: found[0].city, state: 'NC', zip: found[0].zip, street: found[0].street, phone: found[0].phone }) : [];
      });
    } },
  "Everybody's Poker League": { page: 'https://everybodyspokerleague.com/tournament-schedule', format: 'html',
    urls: () => ['https://everybodyspokerleague.com/tournament-schedule'],
    nights: (body, _, now) => lines(body).flatMap((line, i, all) => {
      const [, day, start] = /^(\w+day)s \| (\d{1,2}:\d\d [ap]m)$/i.exec(line) || [];
      if (!DAYS.includes(day)) return [];
      const [, bar, street] = /^(.+?)(?: - (\d.+))?$/.exec(all[i + 1] || '') || [];
      return bar ? feedNight({ weekly: true, bar: bar.replace(/ and /g, ' & '), day, date: nextOn(now, day), at: at24(start), city: 'Las Vegas', state: 'NV', street: street || (/^\d+ \D/.test(all[i + 2] || '') ? all[i + 2] : '') }) : [];
    }) },
});
/** Keeps the nights a league's public schedule still prints. Runs daily: one page shows only the next few days. */
export async function confirmLeagueNights(db, { now = Date.now(), read = readSource, schedules = LEAGUE_SCHEDULES, feeds = LEAGUE_FEEDS, readFeed = readLeagueFeed, lookUp = lookUpTown, zipOf = streetWithZip, until = Infinity, clockNow = Date.now } = {}) {
  const counts = { confirmed: 0, unread: 0, found: 0, published: 0, retimed: 0, doubted: 0, off: 0 };
  const stamp = new Date(now).toISOString();
  const run = new Map();
  // A slow map service may not use up the time of the steps after this one.
  const stop = Math.min(clockNow() + TIME, until);
  const { data: reads, error: unknown } = await db.from('pnm_league_reads').select('organizer,read_at,nights,failing_since').limit(200);
  if (unknown || !Array.isArray(reads)) throw unknown || Error('League Records Unavailable');
  const leagues = [
    ...Object.entries(schedules).map(([organizer, pages]) => ({ organizer, page: pages[0], urls: pages, print: (html) => scheduleNights(html, now),
      open: (url) => read({ url, format: 'html', city: 'Las Vegas', state: 'NV', country: 'US', timezone: 'America/Los_Angeles' }, run) })),
    ...Object.entries(feeds).map(([organizer, feed]) => { let also; return { organizer, page: feed.page, urls: feed.urls(now), whole: true, keepOnly: feed.keepOnly, print: (body, url) => feed.nights(body, url, now), // A list of bars that stands beside several pages is read once.
      open: async (url) => (feed.also ? await (also ||= readFeed(feed.also, feed.format, run)) + '\n' : '') + await readFeed(url, feed.format, run),
      place: async (night) => {
        if (!night.detail) return { address: await zipOf(night) };
        const found = feed.place(await readFeed(night.detail, 'html', run));
        return { address: feedStreet(found), ...(usPhone(found.phone) && { phone: usPhone(found.phone) }) };
      } }; }),
  ];
  for (const { organizer, page, urls, whole, keepOnly, place, open: fetchPage, print } of leagues) {
    const printedNights = [];
    const missed = counts.unread;
    // A page that changed its shape is a page we could not read. It never stops the next league.
    for (const url of urls) {
      const printed = await fetchPage(url).then((body) => print(body, url)).catch(() => null);
      if (printed === null) counts.unread += 1; else printedNights.push(...printed);
    }
    const nights = printedNights.filter((night) => !night.off);
    // One league that stops answering is hidden by the total, so each has its own record. A league
    // that printed nothing last time either may simply have no game.
    const last = reads.find((row) => row.organizer === organizer);
    const well = counts.unread === missed && Boolean(printedNights.length || !(whole || last?.nights));
    const { error: unkept } = await db.from('pnm_league_reads').upsert({ organizer, tried_at: stamp, read_at: well ? stamp : last?.read_at ?? null, nights: well ? nights.length : last?.nights ?? 0,
      failing_since: well ? null : last?.failing_since ?? stamp }, { onConflict: 'organizer' });
    if (unkept) throw unkept;
    if (!printedNights.length) continue;
    const { data, error } = await db.from('pnm_game_imports').select('id,name,city,state,status,source_id,first_seen_at,pnm_game_contacts!inner(organizer,address,phone),pnm_game_sources!inner(url,created_by,state,timezone)')
      .eq('pnm_game_contacts.organizer', organizer).in('status', ['published', 'review']).gt('expires_at', stamp).limit(1000);
    if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
    // A night the league calls off this week is shown as off. One it calls on again is taken back.
    // A bar of the same name in another town is not that bar.
    const its = (night, game) => onSchedule([night], game) && night.state === game.state && (letters(night.city || '') === letters(game.city) || sameNumber(game, night));
    const gone = printedNights.filter((night) => night.off).flatMap((night) => data.filter((game) => its(night, game) && !nights.some((other) => other.date === night.date && its(other, game))).map((game) => ({ listing_id: game.id, off_on: night.date, seen_at: stamp })));
    for (const row of gone) {
      const { error: unmarked } = await db.from('pnm_game_closures').upsert(row, { onConflict: 'listing_id,off_on' });
      if (unmarked) throw unmarked;
      counts.off += 1;
    }
    // A page that starts tomorrow has said nothing about tonight.
    const from = printedNights.map((night) => night.date).sort()[0];
    if (whole && counts.unread === missed) for (let start = 0; start < data.length; start += 100) {
      // in-list: bounded to 100 ids
      const { error: kept } = await db.from('pnm_game_closures').delete().in('listing_id', data.slice(start, start + 100).map((game) => game.id)).gte('off_on', from).lt('seen_at', stamp);
      if (kept) throw kept;
    }
    const alive = data.filter((game) => onSchedule(nights, game) || nights.some((night) => sameNumber(game, night)));
    // A feed read from end to end prints every night of the league, so one it dropped ends on its
    // own date. Its page is drawn in the browser and would only look silent, which keeps a game.
    const open = new Set(whole && counts.unread === missed ? [] : data.filter((game) => !alive.includes(game)).map((game) => game.source_id));
    for (let start = 0; start < alive.length; start += 100) {
      // in-list: bounded to 100 ids
      const batch = alive.slice(start, start + 100);
      const { error: refused } = await db.from('pnm_game_imports').update({ last_seen_at: stamp, expires_at: new Date(now + LIFE).toISOString() })
        .in('id', batch.map((game) => game.id)).in('status', ['published', 'review']);
      if (refused) throw refused;
      // A page whose every night is confirmed here counts as read, so a site that refuses us is left alone.
      const { error: unsaved } = await db.from('pnm_game_sources').update({ last_run: stamp, failed: false })
        .in('id', [...new Set(batch.map((game) => game.source_id))].filter((id) => !open.has(id))).eq('read_by', 'person');
      if (unsaved) throw unsaved;
    }
    counts.confirmed += alive.length;
    // A bar that moved its start from 7:00 to 6:30 would send players half an hour late.
    const moved = whole && !keepOnly ? alive.flatMap((game) => { const time = newStart(nights, game, data); return time ? [{ game, time }] : []; }) : [];
    // When many moved at once it is the page that changed, not the bars.
    const believed = moved.length <= Math.max(2, alive.length / 10) ? await twiceSaid(db, moved, whole && !keepOnly ? alive : [], now) : [];
    counts.doubted += moved.length - believed.length;
    for (const { game, time } of believed) {
      const { error: unmoved } = await db.from('pnm_game_imports').update({ name: game.name.replace(/ \d{1,2}:\d\d [AP]M$/, ' ' + time) }).eq('id', game.id).eq('name', game.name);
      if (unmoved) throw unmoved;
      counts.retimed += 1;
    }
    const bare = alive.filter((game) => { const contact = [game.pnm_game_contacts].flat()[0]; return contact && !contact.address; })
      .flatMap((game) => { const printed = ownNight(nights.filter((night) => (night.address || night.street) && night.state === game.state && onSchedule([night], game)), game); return printed ? [{ game, printed }] : []; });
    // A street without its ZIP takes two lookups, so a few are finished each day, never the same few.
    const finished = [...bare.filter(({ printed }) => printed.address), ...todaysShare(bare.filter(({ printed }) => !printed.address), 5, now)];
    for (const { game, printed } of keepOnly ? [] : finished) {
      const address = printed.address || (clockNow() < stop && await zipOf(printed).catch(() => null));
      if (!address) continue;
      const { error: unplaced } = await db.from('pnm_game_contacts').update({ address, lat: null, lng: null }).eq('listing_id', game.id).neq('kind', 'home_group');
      if (unplaced) throw unplaced;
    }
    if (!keepOnly) await addNewNights(db, { organizer, page, nights, data, now, counts, lookUp, place: clockNow() < stop && (async (night) => (clockNow() < stop ? place?.(night) : null)) });
  }
  return counts;
}

/**
 * The one start a league now prints for this bar, when it is not the one we show. A bar with two
 * starts a night, two listings or a monthly night is left alone: nobody can say which one moved.
 */
function newStart(nights, game, data) {
  const at = (name) => letters(/ At (.+?)(?: Poker)?(?:, |$)/.exec(name)?.[1] || '');
  const shown = startIn(game.name);
  if (!shown || /, (?:\dst|\dnd|\drd|\dth|Last) \w+day\b/.test(game.name)) return null;
  if (data.some((other) => other !== game && at(other.name) === at(game.name) && other.city === game.city && other.state === game.state && dayIn(other.name) === dayIn(game.name))) return null;
  const own = nights.filter((night) => night.time && letters(night.venue || '') === at(game.name) && night.day === dayIn(game.name) && night.state === game.state && letters(night.city || '') === letters(game.city));
  const starts = new Set(own.map((night) => night.time));
  return starts.size === 1 && !starts.has(shown) && !own.some((night) => night.several) ? [...starts][0] : null;
}
const SMALL_MOVE = 90;
const minutes = (start) => { const [, hour, minute, half] = /^(\d{1,2}):(\d\d) ([AP])M$/.exec(start); return (Number(hour) % 12 + (half === 'P' ? 12 : 0)) * 60 + Number(minute); };
/**
 * A start that moved a little is believed at once. One that moved by more than ninety minutes may be
 * a holiday hour or a typing slip, so it waits until the page says the same on a later night.
 */
async function twiceSaid(db, moved, alive, now) {
  const far = moved.filter(({ game, time }) => Math.abs(minutes(time) - minutes(startIn(game.name))) > SMALL_MOVE);
  const { data: hints, error } = await db.from('pnm_game_start_hints').select('listing_id,start,first_seen').limit(1000);
  if (error) throw error;
  const today = new Date(now).toISOString().slice(0, 10);
  const held = ({ game, time }) => hints.find((hint) => hint.listing_id === game.id && hint.start === time);
  const refused = (one) => held(one)?.first_seen === 'infinity';
  // A page that says the old start again takes its doubt back.
  const settled = hints.filter((hint) => hint.first_seen !== 'infinity' && alive.some((game) => game.id === hint.listing_id) && !moved.some(({ game }) => game.id === hint.listing_id)).map((hint) => hint.listing_id).slice(0, 100);
  // in-list: bounded to 100 ids
  const { error: kept } = settled.length ? await db.from('pnm_game_start_hints').delete().in('listing_id', settled).neq('first_seen', 'infinity') : {};
  if (kept) throw kept;
  const sure = [];
  for (const one of far) {
    const hint = held(one);
    if (hint && hint.first_seen < today) sure.push(one);
    if (hint) continue;
    const { error: unsaved } = await db.from('pnm_game_start_hints').upsert({ listing_id: one.game.id, start: one.time, first_seen: today }, { onConflict: 'listing_id,start' });
    if (unsaved) throw unsaved;
  }
  return moved.filter((one) => !refused(one) && (!far.includes(one) || sure.includes(one)));
}
// Two bars of one town may share a word. A street goes to the bar with the whole name, or to the only one it can be.
function ownNight(found, game) {
  const place = letters(/ At (.+?)(?: Poker)?(?:, |$)/.exec(game.name)?.[1] || '');
  return found.find((night) => letters(night.venue || '') === place) || (new Set(found.map((night) => night.venue)).size === 1 ? found[0] : undefined);
}
// A league typed a North Carolina ZIP for a bar in New Jersey. Its name, number and day still say which bar it is.
function sameNumber(game, night) {
  const phone = [game.pnm_game_contacts].flat()[0]?.phone;
  const place = / At (.+?)(?: Poker)?(?:, |$)/.exec(game.name)?.[1] || '';
  return Boolean(phone && phone === night.phone && dayIn(game.name) === night.day && letters(place) === letters(night.venue));
}
const door = (address) => /^(\d+).* (\d{5})$/.exec(address || '')?.slice(1).join(' ');
/** One bar spelled two ways: the same street number and ZIP that day, or the same town and hour under a name that starts alike. */
function sameDoor(game, night) {
  if (dayIn(game.name) !== night.day) return false;
  const address = [game.pnm_game_contacts].flat()[0]?.address;
  if (address && night.address && door(address) === door(night.address)) return true;
  const place = / At (.+?)(?: Poker)?(?:, |$)/.exec(game.name)?.[1] || '';
  return game.city === night.city && startIn(game.name) === night.time && core(place).slice(0, 4) === core(night.venue).slice(0, 4);
}
const NEW_A_DAY = 12;
// Schedules print at most 12 days ahead, so a date this far past the first sighting is a later week.
const PROVEN = 14 * 86400000;
/**
 * Adds the nights a league prints that we do not list. One date may be a single event, so a new
 * night waits for review and is published by itself once the schedule prints it for a second
 * week. A hidden or claimed listing keeps its name in the directory, so it is never added again.
 */
async function addNewNights(db, { organizer, page, nights, data, now, counts, lookUp, place }) {
  const home = data.map((game) => [game.pnm_game_sources].flat()[0]).find((source) => source?.created_by);
  if (!home) return;
  // A holiday game at another hour is not a second week of the same night.
  const proven = (game) => {
    // The league's own page calls it weekly, so there is nothing to wait for.
    if (nights.some((night) => night.weekly && night.state === game.state && onSchedule([night], game) && (!startIn(game.name) || startIn(game.name) === night.time))) return true;
    const dates = new Set(nights.filter((night) => onSchedule([night], game) && (!startIn(game.name) || startIn(game.name) === night.time)).map((night) => night.date));
    return dates.size > 1 || [...dates].some((date) => Date.parse(date) > Date.parse(game.first_seen_at) + PROVEN);
  };
  const publish = async (id) => {
    // reviewed_at stays empty: the schedule proved it, and no person is said to have looked.
    const { data: shown, error } = await db.from('pnm_game_imports').update({ status: 'published', reviewed_by: home.created_by }).eq('id', id).eq('status', 'review').is('reviewed_at', null).select('id');
    if (error) throw error;
    counts.published += shown.length;
  };
  const { data: waiting, error: unread } = await db.from('pnm_game_imports').select('id,name,city,state,first_seen_at,pnm_game_sources!inner(permission),pnm_game_votes(vote)')
    .eq('status', 'review').eq('pnm_game_sources.permission', FOUND_BY_SCHEDULE).gt('expires_at', new Date(now).toISOString()).limit(500);
  if (unread) throw unread;
  // A game players called closed is in review for a person. The schedule cannot overrule them.
  for (const game of waiting) if (game.name.startsWith(organizer) && !game.pnm_game_votes?.some(({ vote }) => vote === 'closed') && proven(game)) await publish(game.id);
  // One league leaves 7:00 PM on nights its own site starts at one. Its clock is copied only when
  // it agrees with nearly every start we already know; otherwise the night is added without one.
  const clocks = data.flatMap((game) => { const night = startIn(game.name) && nights.find((one) => onSchedule([one], game)); return night ? [nights.some((one) => onSchedule([one], game) && one.time === startIn(game.name))] : []; });
  const punctual = clocks.length > 4 && clocks.filter(Boolean).length >= clocks.length * 0.9;
  // Every word of "Free Poker Network" is a plain one, and a name with nothing left matches every bar.
  const brand = core(organizer).slice(0, 8);
  const seen = new Set();
  let opened = 0;
  // Nights whose street nobody can complete would otherwise stand in front of every new one.
  const start = Math.floor(now / DATE) * NEW_A_DAY % nights.length;
  for (const night of [...nights.slice(start), ...nights.slice(0, start)]) {
    if (counts.found >= NEW_A_DAY) return;
    if (!night.venue || !(night.address || (place && (night.detail || night.street))) || /\bonline\b/i.test(night.words) || core(night.venue).length < 4 || (brand && core(night.venue).startsWith(brand))) continue;
    const key = [night.venue, night.city, night.day].join('|').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (data.some((game) => sameNumber(game, night) || (game.state === night.state && (onSchedule([night], game) || sameDoor(game, night))))) continue;
    const [, hour, minute, half] = /^(\d{1,2}):(\d\d) ([AP])M$/.exec(night.time) || [];
    if (!hour) continue;
    if (!night.address) {
      if (opened >= NEW_A_DAY) continue;
      opened += 1;
      Object.assign(night, await place(night).catch(() => null));
      if (!night.address) continue;
    }
    const timezone = night.timezone || data.map((game) => game.state === night.state && zoneOf(game)).find(Boolean) || US_STATE_TIME_ZONES[night.state];
    // A feed's state is read from a ZIP somebody typed, so its town must really be there.
    if (night.timezone && !await lookUp(night.state, night.city).catch(() => null)) continue;
    // The league's page for this state and clock, when one of its bars already has one.
    const near = data.find((game) => game.state === night.state && zoneOf(game) === timezone);
    const own = night.detail || (night.timezone && near ? [near.pnm_game_sources].flat()[0].url : page);
    const added = await addFoundGame(db, { kind: 'bar_league', organizer, venue_name: night.venue, city: night.city, state: night.state, timezone, day: night.day, rate: 'weekly',
      time: punctual ? String(Number(hour) % 12 + (half === 'P' ? 12 : 0)).padStart(2, '0') + ':' + minute : '', url: own, ...(night.phone && { phone: night.phone }), address: night.address, permission: FOUND_BY_SCHEDULE }, home.created_by, new Date(now));
    if (!added.id) continue;
    counts.found += 1;
    if (night.weekly || new Set(nights.filter((one) => one.venue === night.venue && one.city === night.city && one.day === night.day && one.time === night.time).map((one) => one.date)).size > 1) await publish(added.id);
  }
}

const CENSUS = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?';
// One word of the road's own name, never its direction or kind, must be in both. "State St" and "West Ave"
// have no other word, so those count when nothing else is left, and for "E St" the letters do. A league
// may leave out one letter. Main St is not Main Ave, and "ND-8" is neither 8th Ave nor County Road 8.
const KINDS_OF_ROAD = { street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', boulevard: 'blvd', lane: 'ln', court: 'ct', place: 'pl', parkway: 'pkwy', circle: 'cir', terrace: 'ter', trail: 'trl' };
const ROAD_KIND = /^(?:st|ave|rd|dr|blvd|ln|ct|pl|pkwy|cir|ter|trl|way)$/;
const ROAD_WORDS = /^(?:north|south|east|west|northeast|northwest|southeast|southwest|rte|us|state|county|co|plaza)$/;
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
function oneLetterOff(a, b) {
  let from = 0, back = 0;
  while (from < Math.min(a.length, b.length) && a[from] === b[from]) from += 1;
  while (back < Math.min(a.length, b.length) - from && a.at(-1 - back) === b.at(-1 - back)) back += 1;
  return from > 0 && from + back >= Math.max(a.length, b.length) - 1;
}
const plainRoad = (street) => street.replace(/\bM\.?L\.?K\b\.?/i, 'Martin Luther King').toLowerCase().replace(/^\S+ /, '').replace(/'/g, '').replace(/\b([ns])\. ?([ew])\b\.?/g, '$1$2').replace(/\b(o|mc) (?=[a-z]{3})/g, '$1');
function roadOf(street) {
  const line = plainRoad(street);
  const owner = /\bus\b/.test(line) ? 'us' : /\b(?:county|cr|co)\b/.test(line) ? 'county' : /\b(?:state|sr)\b|\b[a-z]{2}-\d/.test(line) ? 'state' : '';
  const highway = owner || /\b(?:hwy|highway|rte|route|rt)\b/.test(line);
  const words = (line.match(/[a-z0-9]+/g) || []).map((word) => KINDS_OF_ROAD[word] || (ORDINALS.includes(word) ? String(ORDINALS.indexOf(word) + 1) : word.replace(/^(\d+)[a-z]+$/, '$1').replace(/^(?:rt|route)$/, 'rte')))
    .map((word) => (highway && /^\d+$/.test(word) ? 'highway ' + word : word));
  const kept = words.filter((word) => !ROAD_KIND.test(word) && !/^(?:[nsew]|[ns][ew]|hwy|highway|the)$/.test(word));
  const own = kept.filter((word) => !ROAD_WORDS.test(word));
  const kinds = words.filter((word) => ROAD_KIND.test(word));
  return { owner: own.some((word) => word.startsWith('highway ')) ? owner : '', kind: kinds.at(-1), names: own.length ? own : kept.length ? kept : [words.filter((word, at) => !ROAD_KIND.test(word) || (kinds.length > 1 ? at === words.indexOf(kinds[0]) : words.length === 1)).join('')] };
}
function sameRoad(street, road) {
  const asked = roadOf(street), found = roadOf(road);
  if ((asked.owner && found.owner && asked.owner !== found.owner) || (asked.kind && found.kind && asked.kind !== found.kind)) return false;
  return found.names.some((word) => word && asked.names.some((name) => name === word || (word.length > 5 && /^[a-z]+$/.test(word) && oneLetterOff(name, word))));
}
// "736 S Benton Dr" and "736 Benton Dr N" are two doors, a mile apart. A "NE-2" is a Nebraska highway and no direction.
const sides = (street) => (plainRoad(street).match(/(?<![\w-])(?:(?:n|north|s|south)?(?:e|east|w|west)|n|north|s|south)(?![\w-])/g) || [])
  .map((word) => word.replace(/north|south|east|west/g, (name) => name[0])).sort();
/** 2 when both name the same sides, 1 when one names fewer, 0 when they name different ones. */
function sideMatch(street, road) {
  const [few, many] = [sides(street), sides(road)].sort((a, b) => a.length - b.length);
  return few.every((side) => many.includes(side)) ? (few.length === many.length ? 2 : 1) : 0;
}
/**
 * One printed door as { lat, lng, zip } The Census misses new streets, highways and many
 * small towns, so OpenStreetMap is asked second, at most once a second as its rules ask. Its answer
 * counts only for the same house number on the same road in the same state and ZIP area: a street alone is not a door.
 * Neither map may answer with the other side of town, or with two doors that are not next to each other.
 */
async function findDoor(address, { fetcher = fetch, rest = 1100 } = {}) {
  const asked = address.replace(/,? (?:#|(?:Suite|Ste|Unit|Bldg)(?![a-z])\.?) ?[\w-]+/i, '').replace(/\bFlorida (?=A1A\b)/, 'State Road ');
  const [, street, state, zip] = /^([^,]+),.* ([A-Z]{2})(?: (\d{5}))?$/.exec(asked) || [];
  if (!street) return null;
  const number = /^[A-Z]?\d+[A-Z]?\b/i.exec(street)?.[0].toUpperCase();
  const ask = (url) => fetcher(url, { headers: { 'User-Agent': 'Smarter.Poker Home Games (+https://smarter.poker/)' }, signal: AbortSignal.timeout(6000) }).then((reply) => (reply.ok ? reply.json() : null)).catch(() => null);
  const near = (found) => !zip || found?.slice(0, 3) === zip.slice(0, 3);
  const point = (lat, lng, found) => (lat > 17 && lat < 72 && lng > -180 && lng < -64 && /^\d{5}$/.test(found || zip) ? { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, zip: found || zip } : null);
  const answers = (await ask(CENSUS + new URLSearchParams({ address: asked, benchmark: 'Public_AR_Current', format: 'json' })))?.result?.addressMatches || [];
  const found = answers.map((match) => { const [, road, there, posted] = /^([^,]+),.*?([A-Z]{2}), (\d{5})$/.exec(match.matchedAddress || '') || []; return { road: road || '', side: sideMatch(street, road || ''), there, posted, lat: match.coordinates?.y, lng: match.coordinates?.x }; })
    .filter(({ road, there, posted }) => there === state && near(posted) && sameRoad(street, road));
  const exact = found.filter(({ side }) => side === 2);
  const plain = found.filter(({ side }) => side === 1);
  // A road printed without its side is one door only while no answer names another side.
  const doors = exact.length ? exact : plain.length === found.length ? plain : [];
  if (doors.length && doors.every(({ lat, lng }) => Math.hypot(lat - doors[0].lat, lng - doors[0].lng) < 0.01)) return point(doors[0].lat, doors[0].lng, doors[0].posted);
  if (!number) return null;
  await new Promise((done) => setTimeout(done, rest));
  const places = await ask('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: asked, countrycodes: 'us', format: 'jsonv2', addressdetails: '1', limit: '3' }));
  const door = Array.isArray(places) && places.find(({ address: at }) => at?.house_number?.toUpperCase() === number && at.road && sameRoad(street, '0 ' + at.road) && sideMatch(street, '0 ' + at.road) > 0 && at['ISO3166-2-lvl4'] === 'US-' + state && near(at.postcode));
  return door ? point(Number(door.lat), Number(door.lon), door.address.postcode?.slice(0, 5)) : null;
}
/** The full address of a street a league prints without its ZIP, or null when nobody knows that door. */
export async function streetWithZip({ street, city, state }, options) {
  const door = await findDoor(`${street}, ${city}, ${state}`, options);
  return door && feedStreet({ street, city, state, zip: door.zip });
}
// A street or a town nobody can place stays on the list for good. Starting each day where the
// last one stopped keeps fifteen of those from holding back every new one behind them.
const todaysShare = (list, size, now) => { const start = Math.floor(now / DATE) * size % (list.length || 1); return [...list.slice(start), ...list.slice(0, start)].slice(0, size); };
const PLACES_RUN = 15;
/** Puts a printed street on the map, so directions, pins and distances are exact. */
export async function placeAddresses(db, { fetcher = fetch, rest, now = Date.now(), until = Infinity, clockNow = Date.now } = {}) {
  const counts = { placed: 0, unknown: 0 };
  const { data, error } = await db.from('pnm_game_contacts').select('listing_id,address').not('address', 'is', null).is('lat', null).neq('kind', 'home_group')
    .order('listing_id').limit(1000);
  if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
  for (const address of todaysShare([...new Set(data.map((row) => row.address))], PLACES_RUN, now)) {
    if (clockNow() > until) break;
    const door = await findDoor(address, { fetcher, rest });
    if (!door) { counts.unknown += 1; continue; }
    const { error: unsaved } = await db.from('pnm_game_contacts').update({ lat: door.lat, lng: door.lng }).eq('address', address).is('lat', null).neq('kind', 'home_group');
    if (unsaved) throw unsaved;
    counts.placed += 1;
  }
  return counts;
}

// Every page gets at least two readings inside the month its games are kept.
const RECHECK_AFTER = 7 * 86400000;
const PER_RUN = 60;
const TIME = 80000;
// 69 Meetup groups and 195 bar nights sit on sites that refuse every robot, so nothing could
// ever confirm them and all would have ended on January 31, 2027. Silence is not an ending.
const UNREADABLE_LIFE = 90 * 86400000;
/**
 * Opens the pages read longest ago and keeps the games they still advertise. A page that
 * prints its days without this game's lets it end on its own date. A page that will not answer
 * a robot, or that prints no day at all, proves nothing: its game stays up to 90 days after it was last seen, and
 * its card says Needs Confirmation. Nothing is published, changed or removed here.
 */
export async function recheckFoundGames(db, { now = Date.now(), read = readSource, clockNow = Date.now, until = Infinity } = {}) {
  const counts = { kept: 0, silent: 0, ended: 0 };
  const { data, error } = await db.from('pnm_game_sources').select('id,url,format,city,state,country,timezone,enabled,last_run')
    .eq('enabled', true).eq('read_by', 'person').lt('last_run', new Date(now - RECHECK_AFTER).toISOString())
    .order('last_run', { ascending: true }).order('id').limit(PER_RUN);
  if (error || !Array.isArray(data)) throw Error('Discovery Registry Unavailable');
  const run = new Map();
  const stamp = new Date(now).toISOString();
  const stop = Math.min(clockNow() + TIME, until);
  for (const source of data) {
    // The rest keep their place at the head of tomorrow's line.
    if (clockNow() > stop) break;
    // A social page answers a robot with a sign-in screen, which proves nothing.
    let gone = false;
    const html = SHARED_PAGES.test(new URL(source.url).hostname) ? null
      : await read(source, run).catch((error) => { gone = error?.gone === true; return null; });
    const { data: games, error: failed } = await db.from('pnm_game_imports').select('id,name,last_seen_at,expires_at,pnm_game_contacts(address)').eq('source_id', source.id)
      .in('status', ['published', 'review']).gt('expires_at', stamp).limit(200);
    if (failed) throw failed;
    const says = new Map(games.map((game) => [game.id, html === null ? (gone ? false : null) : stillAdvertised(html, game.name, [game.pnm_game_contacts].flat()[0]?.address)]));
    const alive = games.filter((game) => says.get(game.id));
    const silent = games.filter((game) => says.get(game.id) === null);
    for (const game of alive) {
      const { error: refused } = await db.from('pnm_game_imports').update({ last_seen_at: stamp, expires_at: new Date(now + LIFE).toISOString() })
        .eq('id', game.id).in('status', ['published', 'review']);
      if (refused) throw refused;
    }
    for (const game of silent) {
      const until = Date.parse(game.last_seen_at) + UNREADABLE_LIFE;
      if (!(until > Date.parse(game.expires_at))) continue;
      const { error: refused } = await db.from('pnm_game_imports').update({ expires_at: new Date(until).toISOString() })
        .eq('id', game.id).in('status', ['published', 'review']);
      if (refused) throw refused;
    }
    counts.kept += alive.length;
    counts.silent += silent.length;
    counts.ended += games.length - alive.length - silent.length;
    const { error: unsaved } = await db.from('pnm_game_sources').update({ last_run: stamp, failed: !alive.length }).eq('id', source.id);
    if (unsaved) throw unsaved;
  }
  return counts;
}

const TOWN_RUN = 15;
/** One town's middle, from the same public postal directory the ZIP search uses, then from OpenStreetMap. */
export async function lookUpTown(state, city, fetcher = fetch) {
  const ask = async (url) => {
    const answer = await fetcher(url, { headers: { 'User-Agent': 'Smarter.Poker Home Games (+https://smarter.poker/)' }, signal: AbortSignal.timeout(6000) }).catch(() => null);
    return answer?.ok ? answer.json().catch(() => null) : null;
  };
  const places = (await ask(`https://api.zippopotam.us/us/${state.toLowerCase()}/${encodeURIComponent(city.toLowerCase())}`))?.places;
  const exact = Array.isArray(places) ? places.filter((row) => letters(row['place name'] || '') === letters(city)) : [];
  const points = (exact.length ? exact : await ask('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ city, state, country: 'us', format: 'json', limit: '1' })) || [])
    .map((row) => [Number(row.latitude ?? row.lat), Number(row.longitude ?? row.lon)])
    .filter(([lat, lng]) => lat > 17 && lat < 72 && lng > -180 && lng < -64);
  return points.length ? [0, 1].map((axis) => Math.round(points.reduce((sum, point) => sum + point[axis], 0) / points.length * 10000) / 10000) : null;
}
/** Finds every town a listing names that we cannot place. Without this its games drop out of a nearby search. */
export async function addNewTowns(db, { lookUp = lookUpTown, now = Date.now(), until = Infinity, clockNow = Date.now } = {}) {
  const towns = await knownTowns(db);
  const wanted = new Map();
  for (let start = 0, page; !page || page.length === 1000; start += 1000) {
    const { data, error } = await db.from('pnm_game_imports').select('state,city').in('status', ['published', 'review']).order('id').range(start, start + 999);
    if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
    page = data;
    for (const { state, city } of page) if (!townKnown(state, city, towns)) wanted.set(state + '|' + city, { state, city });
  }
  const counts = { added: 0, unknown: 0 };
  for (const { state, city } of todaysShare([...wanted.values()], TOWN_RUN, now)) {
    if (clockNow() > until) break;
    const point = await lookUp(state, city).catch(() => null);
    if (!point) { counts.unknown += 1; continue; }
    const { error } = await db.from('pnm_game_towns').upsert({ state, city, lat: point[0], lng: point[1] }, { onConflict: 'state,city' });
    if (error) throw error;
    counts.added += 1;
  }
  return counts;
}

const NUMBERS_RUN = 15;
const NUMBERS_TIME = 45000;
/** The phone OpenStreetMap prints for a bar of this name at this spot, or null. */
export async function mappedPhone({ name, lat, lng }, fetcher = fetch) {
  const mark = core(/ At (.+?)(?: Poker)?(?:, |$)/.exec(name)?.[1] || name.split(',')[0].replace(/ Poker$/, ''));
  if (mark.length < 4) return null;
  const query = `[out:json][timeout:8];nwr(around:250,${lat},${lng})[name][~"^(contact:)?phone$"~"."];out%20tags%2060;`;
  const answer = await fetcher('https://overpass-api.de/api/interpreter?data=' + encodeURI(query).replaceAll('%2520', '%20').replaceAll('+', '%2B'),
    { headers: { 'User-Agent': 'Smarter.Poker Home Games (+https://smarter.poker/)' }, signal: AbortSignal.timeout(9000) });
  if (!answer.ok) return null;
  const found = ((await answer.json()).elements || []).find(({ tags }) => { const other = core(tags?.name || ''); return other.length > 3 && (other.includes(mark) || mark.includes(other)); });
  return found ? usPhone(String(found.tags.phone || found.tags['contact:phone']).split(';')[0]) : null;
}
/**
 * Checks the numbers checked longest ago against a second public source and against the page
 * that printed them. A different number is written beside the one shown, never over it.
 */
export async function recheckNumbers(db, { now = Date.now(), read = readSource, ask = mappedPhone, clockNow = Date.now, until = Infinity } = {}) {
  const counts = { agree: 0, differ: 0, silent: 0 };
  const { data, error } = await db.from('pnm_game_contacts').select('listing_id,kind,phone,other_phone,proof_url,lat,lng,pnm_game_imports!inner(name,city,state,country,status)')
    .not('phone', 'is', null).eq('pnm_game_imports.status', 'published')
    .order('phone_checked_on', { ascending: true, nullsFirst: true }).order('listing_id').limit(NUMBERS_RUN);
  if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
  const today = new Date(now).toISOString().slice(0, 10);
  const stop = Math.min(clockNow() + NUMBERS_TIME, until);
  const run = new Map();
  for (const row of data) {
    if (clockNow() > stop) break;
    const { name, city, state } = [row.pnm_game_imports].flat()[0];
    // A league's office has no bar to compare it with.
    const own = whosePhone(row, name) !== 'League';
    const mapped = own && row.lat !== null ? await ask({ name, lat: row.lat, lng: row.lng }).catch(() => null) : null;
    const page = mapped || SHARED_PAGES.test(new URL(row.proof_url).hostname) ? null
      : await read({ url: row.proof_url, format: 'html', city, state, country: 'US', timezone: 'America/Chicago' }, run).catch(() => null);
    const printed = page !== null && page.replace(/\D/g, '').includes(row.phone.slice(2));
    // Silence keeps what was known. Only an answer changes it.
    const other = mapped ? (mapped === row.phone ? null : mapped) : printed ? null : row.other_phone;
    counts[mapped ? (other ? 'differ' : 'agree') : printed ? 'agree' : 'silent'] += 1;
    const { error: unsaved } = await db.from('pnm_game_contacts').update({ phone_checked_on: today, other_phone: other }).eq('listing_id', row.listing_id);
    if (unsaved) throw unsaved;
  }
  return counts;
}

/**
 * The daily round, in order of what a player loses without it. Each step keeps to the time
 * left and answers for itself, so one that fails or runs long never stops the next.
 */
const ROUND = { leagueNights: confirmLeagueNights, foundGames: recheckFoundGames, newTowns: addNewTowns, places: placeAddresses, numbers: recheckNumbers };
export const centralDay = (at = Date.now()) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
export async function refreshPublicGames(db, { until, clockNow = Date.now, round = ROUND } = {}) {
  const done = {};
  // What every listing said before tonight is kept first, so one press can put a bad night back.
  // Without that record nothing is changed: a day's delay is cheaper than a night nobody can undo.
  const day = centralDay(clockNow());
  const { error: unkept } = await db.rpc('pnm_game_nightly_begin', { p_day: day });
  if (unkept) return { undo: { error: 'The Night Was Not Recorded, So Nothing Was Changed: ' + String(unkept.message || unkept).slice(0, 120) } };
  for (const [name, step] of Object.entries(round)) {
    done[name] = clockNow() > until ? { error: 'No Time Left Today' }
      : await step(db, { until }).catch((error) => ({ error: String(error?.message || error).slice(0, 160) }));
  }
  const { data: changed, error: unfinished } = await db.rpc('pnm_game_nightly_finish', { p_day: day });
  done.undo = unfinished ? { error: String(unfinished.message || unfinished).slice(0, 160) } : { changed };
  return done;
}

/** The one minute of each hour saved games are looked at. A skipped minute waits an hour. */
export const REMINDER_MINUTE = 12;
/** A player who set a play limit, or muted us since asking, is never told to go and play. */
async function mayTell(db, user, now) {
  const [limits, prefs] = await Promise.all([
    db.from('responsible_gaming_limits').select(PLAY_LIMIT_COLUMNS).eq('user_id', user).maybeSingle(),
    db.from('notification_preferences').select('mute_all').eq('user_id', user).maybeSingle(),
  ]);
  if (limits.error || prefs.error) throw limits.error || prefs.error;
  return !hasPlayLimit(limits.data, now.getTime()) && prefs.data?.mute_all !== true;
}
const A_WEEK = 3;
/** False once a player has had three of one kind this week. What they chose day by day, a saved game's reminder, is not counted. */
async function underCap(db, user, kind, now) {
  const { count, error } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user).eq('type', 'venue_alert').eq('data->>kind', kind)
    .gt('created_at', new Date(now.getTime() - 7 * DATE).toISOString());
  if (error) throw error;
  return count < A_WEEK;
}
/** The players who switched one message about their saved games off. */
async function switchedOff(db, key) {
  const { data, error } = await db.from('pnm_game_player_settings').select('user_id').eq(key, false).limit(10000);
  if (error || !Array.isArray(data)) throw error || Error('Player Settings Unavailable');
  return new Set(data.map((row) => row.user_id));
}
/**
 * Tells a player in the morning that a game they saved meets today. Only a saved game, only
 * its own player, once a day. Rides the minute push dispatcher, and never throws.
 */
export async function remindSavedGames(db, now = new Date()) {
  if (now.getUTCMinutes() !== REMINDER_MINUTE) return { due: false };
  const counts = { due: true, sent: 0 };
  try {
    const off = await switchedOff(db, 'remind');
    for (let start = 0, page; !page || page.length === 1000; start += 1000) {
      const { data, error } = await db.from('pnm_game_saves')
        .select('user_id,listing_id,reminded_on,pnm_game_imports!inner(name,city,state,frequency,expires_at,pnm_game_closures(off_on),pnm_game_sources!inner(state,timezone,enabled))')
        .eq('pnm_game_imports.status', 'published').gt('pnm_game_imports.expires_at', now.toISOString())
        .order('user_id').order('listing_id').range(start, start + 999);
      if (error || !Array.isArray(data)) throw error || Error('Saved Games Unavailable');
      page = data;
      for (const row of page) {
        const game = row.pnm_game_imports;
        const { enabled } = [game.pnm_game_sources].flat()[0];
        const timezone = zoneOf(game);
        const night = nextNight({ ...game, timezone, closed: closedDates(game) }, now);
        const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', hour: 'numeric' }).format(now));
        if (!enabled || !night?.sure || night.days !== 0 || hour < 9 || hour > 20 || (night.starts !== null && hour * 60 >= night.starts) || row.reminded_on >= night.date || off.has(row.user_id)) continue;
        if (!await mayTell(db, row.user_id, now)) continue;
        // Claimed first, so two dispatchers in one minute cannot both send it.
        const { data: mine, error: refused } = await db.from('pnm_game_saves').update({ reminded_on: night.date })
          .eq('user_id', row.user_id).eq('listing_id', row.listing_id).or(`reminded_on.is.null,reminded_on.lt.${night.date}`).select('listing_id');
        if (refused) throw refused;
        if (!mine.length) continue;
        const label = nightLabel(night, game.name, game.frequency);
        // Venue Alerts is a switch players already have. A type of its own would have none to turn it off.
        const { error: unsent } = await db.from('notifications').insert({ user_id: row.user_id, type: 'venue_alert', title: 'Your Saved Poker Night Is Today',
          message: `${game.name.slice(0, game.name.lastIndexOf(', '))} In ${game.city}, ${label}. Call Before You Go.`,
          link: '/hub/home-games/imported/' + row.listing_id, data: { kind: 'saved_poker_night', listing_id: row.listing_id, date: night.date } });
        if (unsent) throw unsent;
        counts.sent += 1;
      }
    }
  } catch (error) {
    counts.error = String(error?.message || error).slice(0, 160);
    console.warn('[home-games] saved poker night reminders failed:', counts.error);
  }
  return counts;
}

const ASK_MINUTE = 22;
const ASK_AGAIN = 30 * DATE;
/** The morning after a saved game met, asks the player who saved it how it went: once a month for each game at most. */
export async function askAfterGames(db, now = new Date()) {
  if (now.getUTCMinutes() !== ASK_MINUTE) return { due: false };
  const counts = { due: true, sent: 0 };
  try {
    const off = await switchedOff(db, 'ask_after');
    const since = new Date(now.getTime() - ASK_AGAIN).toISOString().slice(0, 10);
    for (let start = 0, page; !page || page.length === 1000; start += 1000) {
      const { data, error } = await db.from('pnm_game_saves')
        .select('user_id,listing_id,asked_on,saved_at,pnm_game_imports!inner(name,city,state,frequency,pnm_game_closures(off_on),pnm_game_sources!inner(state,timezone,enabled))')
        .eq('pnm_game_imports.status', 'published').gt('pnm_game_imports.expires_at', now.toISOString())
        .order('user_id').order('listing_id').range(start, start + 999);
      if (error || !Array.isArray(data)) throw error || Error('Saved Games Unavailable');
      page = data;
      for (const row of page) {
        const game = { ...row.pnm_game_imports, timezone: zoneOf(row.pnm_game_imports), closed: closedDates(row.pnm_game_imports) };
        const hour = localHour(game.timezone, now);
        const yesterday = localDay(game.timezone, new Date(now.getTime() - DATE));
        if (hour < 11 || hour > 18 || row.asked_on > since || off.has(row.user_id) || lastNight(game, now, 1) !== yesterday) continue;
        // Saved this morning, after the game: there is nothing to ask about yet.
        if (localDay(game.timezone, new Date(row.saved_at)) > yesterday || !nextNight(game, now)?.sure) continue;
        if (!await mayTell(db, row.user_id, now) || !await underCap(db, row.user_id, 'poker_night_check', now)) continue;
        const { data: mine, error: refused } = await db.from('pnm_game_saves').update({ asked_on: yesterday })
          .eq('user_id', row.user_id).eq('listing_id', row.listing_id).or(`asked_on.is.null,asked_on.lt.${yesterday}`).select('listing_id');
        if (refused) throw refused;
        if (!mine.length) continue;
        const { error: unsent } = await db.from('notifications').insert({ user_id: row.user_id, type: 'venue_alert', title: 'Did You Play Last Night?',
          message: `${game.name.slice(0, game.name.lastIndexOf(', '))} In ${game.city}. Tell Other Players If It Ran. It Takes Two Taps.`,
          link: '/hub/home-games/imported/' + row.listing_id + '#went', data: { kind: 'poker_night_check', listing_id: row.listing_id, date: yesterday } });
        if (unsent) throw unsent;
        counts.sent += 1;
      }
    }
  } catch (error) {
    counts.error = String(error?.message || error).slice(0, 160);
    console.warn('[home-games] asking after saved games failed:', counts.error);
  }
  return counts;
}

const ALERT_HOUR = 11;
const ALERT_MINUTE = 32;
const ALERT_MILES = 25;
/** Once a day, tells each player who asked about the poker nights newly listed near their town. */
export async function tellNewGames(db, now = new Date()) {
  if (now.getUTCMinutes() !== ALERT_MINUTE || localHour('America/Chicago', now) !== ALERT_HOUR) return { due: false };
  const counts = { due: true, sent: 0 };
  try {
    const stamp = now.toISOString();
    const { data: wanted, error } = await db.from('pnm_game_area_alerts').select('user_id,city,state,lat,lng,told_through').eq('new_games', true).order('told_through').limit(1000);
    if (error || !Array.isArray(wanted)) throw error || Error('Town Alerts Unavailable');
    if (!wanted.length) return counts;
    // A game two weeks old is not news, so one quiet town cannot make this read every game we list.
    const oldest = new Date(Math.max(Date.parse(wanted[0].told_through), now.getTime() - 14 * DATE)).toISOString();
    const fresh = [];
    for (let start = 0, page; !page || page.length === 1000; start += 1000) {
      const { data, error: unread } = await db.from('pnm_game_imports').select('id,name,city,state,published_at,pnm_game_contacts!inner(kind,phone,email,lat,lng)')
        .eq('status', 'published').gt('expires_at', stamp).gt('published_at', oldest).order('published_at').order('id').range(start, start + 999);
      if (unread || !Array.isArray(data)) throw unread || Error('Public Games Unavailable');
      page = data;
      fresh.push(...page);
    }
    const towns = fresh.length ? await knownTowns(db) : {};
    for (const alert of wanted) {
      const near = fresh.filter((game) => {
        const contact = [game.pnm_game_contacts].flat()[0];
        if (Date.parse(game.published_at) <= Date.parse(alert.told_through) || !(contact?.phone || contact?.email || contact?.kind === 'home_group')) return false;
        const miles = Number.isFinite(contact.lat) ? milesToPoint(alert, [contact.lat, contact.lng]) : milesToTown(alert, game.city, game.state, towns);
        return miles !== null && miles <= ALERT_MILES;
      });
      if (!near.length || !await mayTell(db, alert.user_id, now) || !await underCap(db, alert.user_id, 'new_poker_nights', now)) continue;
      // Claimed first: a second dispatcher in this minute finds nothing left to tell.
      const { data: mine, error: refused } = await db.from('pnm_game_area_alerts').update({ told_through: near.at(-1).published_at })
        .eq('user_id', alert.user_id).eq('told_through', alert.told_through).select('user_id');
      if (refused) throw refused;
      if (!mine.length) continue;
      const bars = [...new Set(near.map((game) => game.name.slice(0, game.name.lastIndexOf(', '))))];
      const { error: unsent } = await db.from('notifications').insert({ user_id: alert.user_id, type: 'venue_alert',
        title: near.length === 1 ? 'A New Poker Night Near You' : `${near.length} New Poker Nights Near You`,
        message: `${near.length === 1 ? near[0].name : bars.slice(0, 2).join(', ') + (bars.length > 2 ? ` And ${bars.length - 2} More` : '')}. Within ${ALERT_MILES} Miles Of ${alert.city}. Call Before You Go.`,
        link: '/hub/home-games/imported/' + near[0].id, data: { kind: 'new_poker_nights', listings: near.slice(0, 20).map((game) => game.id) } });
      if (unsent) throw unsent;
      counts.sent += 1;
    }
  } catch (error) {
    counts.error = String(error?.message || error).slice(0, 160);
    console.warn('[home-games] new poker night alerts failed:', counts.error);
  }
  return counts;
}

// Owner's order, January 2, 2027: a weekly message goes out Thursday afternoon, before the weekend.
const WEEK_HOUR = 15, WEEK_MINUTE = 42;
/** Thursday in the eighteen minutes before 4 PM Central, the nearest public nights of the coming week, for players who asked for it. `list` reads them. */
export async function tellPokerWeek(db, list, now = new Date()) {
  const day = localDay('America/Chicago', now);
  if (now.getUTCMinutes() < WEEK_MINUTE || localHour('America/Chicago', now) !== WEEK_HOUR || new Date(day + 'T12:00:00Z').getUTCDay() !== 4) return { due: false };
  const counts = { due: true, sent: 0 };
  try {
    const { data: wanted, error } = await db.from('pnm_game_area_alerts').select('user_id,city,state,lat,lng,weekly_on').eq('weekly', true).order('user_id').limit(1000);
    if (error || !Array.isArray(wanted)) throw error || Error('Town Alerts Unavailable');
    const towns = new Map();
    // One town is read once, and one player's trouble never ends the note for the rest.
    for (const alert of wanted) try {
      if (alert.weekly_on >= day) continue;
      const town = alert.lat + ',' + alert.lng;
      if (!towns.has(town)) towns.set(town, (await list(db, { from: { lat: alert.lat, lng: alert.lng }, radius: ALERT_MILES, bars: true, offset: 0, limit: 200 }, now)).listings
        .filter((row) => Date.parse(row.starts) < now.getTime() + 7 * DATE));
      const week = towns.get(town);
      const listings = week.slice(0, 3);
      if (!week.length || !await mayTell(db, alert.user_id, now)) continue;
      const { data: mine, error: refused } = await db.from('pnm_game_area_alerts').update({ weekly_on: day }).eq('user_id', alert.user_id)
        .or(`weekly_on.is.null,weekly_on.lt.${day}`).select('user_id');
      if (refused) throw refused;
      if (!mine.length) continue;
      const { error: unsent } = await db.from('notifications').insert({ user_id: alert.user_id, type: 'venue_alert', title: 'Poker Near You This Week',
        message: `${listings.map((row) => [row.title, row.when].filter(Boolean).join(', ')).join('. ')}.${week.length > 3 ? ` And ${week.length - 3} More Within ${ALERT_MILES} Miles Of ${alert.city}.` : ''} Call Before You Go.`,
        link: '/hub/home-games/imported/' + listings[0].id, data: { kind: 'poker_week', date: day } });
      if (unsent) throw unsent;
      counts.sent += 1;
    } catch (error) {
      counts.failed = (counts.failed || 0) + 1;
      console.warn('[home-games] one weekly note failed:', String(error?.message || error).slice(0, 160));
    }
  } catch (error) {
    counts.error = String(error?.message || error).slice(0, 160);
    console.warn('[home-games] weekly poker nights failed:', counts.error);
  }
  return counts;
}
