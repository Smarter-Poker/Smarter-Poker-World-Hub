// A public game a person found on its organizer's own page: a bar league night, a
// lodge game, a senior center table, a public group. There is no calendar to collect,
// so the page is read by a person once and read again by recheckFoundGames after that.
// The phone and email here are ones a business or an organization publishes. A private
// host has neither: players and staff use the public page that host chose.
import { createHash } from 'node:crypto';
import { stateCode } from './adFacts.mjs';
import { PAGE_QUERY, checkedSource, readSource } from './collectorSource.mjs';
import { milesBetweenTowns } from './geoDirectoryServer.mjs';
import { listingTextProblem } from './listingText.mjs';
import { locationProblem } from './memberPrivacy.mjs';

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
  rocknrollpokerleague: { phone: '+17327688007', email: 'info@rnrpokerleague.com', page: 'https://rnrpokerleague.com/contactus' },
});
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const RATES = ['weekly', 'biweekly', 'monthly'];
const WEEKS = ['1st', '2nd', '3rd', '4th', '5th', 'Last'];
const dayIn = (name) => DAYS.find((day) => RegExp(`, (?:[\\w ]+ )?${day}\\b`).test(name));
const GAMES = ['NLH', 'PLO', 'PLO5', 'PLO8', 'Big O', 'Stud', 'Mixed'];
const LIFE = 30 * 86400000;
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
]);

/** Which cell of the picture holds the organizer's logo, or null. "(RnR)" and the like are not part of a name. */
export function organizerLogo(organizer) {
  const cell = ORGANIZER_LOGOS.indexOf(letters(bareName(String(organizer || ''))));
  return cell < 0 ? null : cell;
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
      permission: `Public Page Read By A Person ${checked}. Facts Only: Who, Where, Day And Time. No Written Permission On File.` },
    contact: { organizer, kind, phone: phone || office?.phone || null, email: email || office?.email || null,
      contact_url: secure(input?.contact_url, 500) || pageUrl, proof_url: office?.page || proof, checked_on: checked },
    listing: {
      name, city, state, country: 'US', game_type: GAMES.includes(game) ? game : null, stakes: cost && cost.length <= 40 ? cost : null,
      frequency: day ? rate || null : null, starts_at: null, expires_at: new Date(now.getTime() + LIFE).toISOString(),
      fingerprint: createHash('sha256').update(JSON.stringify(['found', 'us', state, city, organizer, home ? '' : venue, day, time, ...(week ? [week] : [])].map((v) => v.toLowerCase()))).digest('hex'),
    },
  };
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
  const { data: others, error: unread } = await db.from('pnm_game_imports').select('id,name,city').eq('state', made.listing.state)
    .in('status', ['published', 'review', 'suppressed']).limit(1000);
  if (unread) throw unread;
  const same = others.find((row) => letters(row.name) === letters(made.listing.name) && !(milesBetweenTowns(made.listing.state, row.city, made.listing.city) > NEIGHBORS));
  if (same) return { error: `This Night Is Already Listed In ${same.city}. If It Is A Second Location, Put Its Neighborhood In The Venue Name` };
  const { data: known, error: read } = await db.from('pnm_game_sources').select('id,read_by').eq('url', made.source.url).maybeSingle();
  if (read) throw read;
  if (known && known.read_by !== 'person') return { error: 'This Page Is Already Collected As A Feed' };
  let id = known?.id;
  if (!id) {
    const { data, error } = await db.from('pnm_game_sources').insert(made.source).select('id').maybeSingle();
    if (error || !data) throw error || Error('Source Not Saved');
    id = data.id;
  }
  const { data: listing, error: failure } = await db.from('pnm_game_imports').insert({ ...made.listing, source_id: id }).select('id').maybeSingle();
  if (failure || !listing) throw failure || Error('Listing Not Saved');
  const { error: unsaved } = await db.from('pnm_game_contacts').insert({ ...made.contact, listing_id: listing.id });
  if (unsaved) throw unsaved;
  return { id: listing.id };
}

const visible = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^<>]*>/g, ' ').replace(/&#0?39;|&rsquo;|’/g, "'");
const PLAIN = /^(?:the|a|an|at|of|and|bar|grill|pub|club|sports|restaurant|lounge|tavern|league|free|poker|network|post|lodge|american|center|senior)$/i;
/** True when the page still speaks of poker and of this game's own place and day. */
export function stillAdvertised(html, name) {
  const words = visible(html);
  const day = dayIn(name);
  // A league page lists many bars. One that left must not stay because another plays that day.
  const place = / At (.+?)(?: Poker)?(?:, |$)/.exec(name)?.[1] || '';
  const mark = place.split(/[^A-Za-z0-9']+/).find((word) => word.length > 2 && !PLAIN.test(word));
  return (!mark || letters(words).includes(letters(mark))) && /\b(?:poker|hold[\s'-]{0,2}em|omaha)\b/i.test(words)
    && (!day || RegExp(`\\b(?:${day}s?|${day.slice(0, 3)}s?)\\b`, 'i').test(words));
}

const ENDING_SOON = 10 * 86400000;
/** What players can see now, and what will leave the directory unless somebody confirms it. */
export async function publicGameFigures(db, now = new Date()) {
  const live = (fields) => db.from('pnm_game_imports').select(fields, { count: 'exact', head: true })
    .eq('status', 'published').eq('pnm_game_sources.enabled', true).gt('expires_at', now.toISOString());
  const answers = await Promise.all([
    live('id,pnm_game_sources!inner(enabled)'),
    live('id,pnm_game_sources!inner(enabled),pnm_game_contacts!inner(phone,email)').or('phone.not.is.null,email.not.is.null', { referencedTable: 'pnm_game_contacts' }),
    live('id,pnm_game_sources!inner(enabled)').lte('expires_at', new Date(now.getTime() + ENDING_SOON).toISOString()),
  ]);
  const failed = answers.find(({ error, count }) => error || !Number.isInteger(count));
  if (failed) throw failed.error || Error('Public Games Unavailable');
  const [listed, reachable, ending] = answers.map(({ count }) => count);
  return { listed, reachable, ending };
}

// Leagues whose nights another public site prints week by week. The No Limit site and
// Meetup refuse a robot, so without this their games would all end on one day.
const BPO = 'https://barpokeropen.com/leagues/';
export const LEAGUE_SCHEDULES = Object.freeze({
  'No Limit Pub Poker Tour': ['primary', 'south-west-florida', 'jacksonville-florida'].map((region) => `${BPO}no-limit-pub-poker-tour/${region}`),
  'No Limit New York': [BPO + 'no-limit-new-york'],
  'DeepStacks Poker League': ['region-1', 'region-2', 'region-3'].map((region) => `${BPO}deepstacks-poker-league/${region}`),
});
const core = (words) => words.split(/[^A-Za-z0-9']+/).filter((word) => !PLAIN.test(word)).map(letters).join('');
const LAST_WEEK = 7 * 86400000, THREE_WEEKS = 21 * 86400000;
/** The dated nights a schedule page prints: [{ day, words }]. Old results stay on the same page, so the date must be near and fall on its weekday. */
export function scheduleNights(html, now) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, cells]) => {
    const row = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]* (\d{1,2})\/(\d{1,2}) (\d{1,2}:\d\d [ap]m) (.+)$/i.exec(visible(cells).replace(/&amp;/g, ' ').replace(/\s+/g, ' ').trim());
    if (!row) return [];
    const day = DAYS.find((name) => name.startsWith(row[1]));
    const year = new Date(now).getUTCFullYear();
    const near = [year - 1, year, year + 1].map((y) => Date.UTC(y, row[2] - 1, row[3])).find((at) => at > now - LAST_WEEK && at < now + THREE_WEEKS);
    return near && DAYS[(new Date(near).getUTCDay() + 6) % 7] === day ? [{ day, words: row[5] }] : [];
  });
}
/** True when a schedule prints this listing's bar on its day. Towns are spelled more than one way, so the bar's own name counts first. */
export function onSchedule(nights, { name, city }) {
  const place = / At (.+?)(?: Poker)?(?:, |$)/.exec(name)?.[1];
  const day = dayIn(name);
  if (!place || !day) return false;
  const whole = core(place);
  const mark = letters(place.split(/[^A-Za-z0-9']+/).find((word) => word.length > 2 && !PLAIN.test(word)) || '');
  const town = letters(city.split(' ')[0]);
  return nights.some((night) => night.day === day && ((whole.length > 3 && core(night.words).includes(whole))
    || (mark && town && night.words.split(/[\s,]+/).some((word) => letters(word) === mark) && letters(night.words).includes(town))));
}
/** Keeps the nights a league's public schedule still prints. Runs daily: one page shows only the next few days. */
export async function confirmLeagueNights(db, { now = Date.now(), read = readSource, schedules = LEAGUE_SCHEDULES } = {}) {
  const counts = { confirmed: 0, unread: 0 };
  const stamp = new Date(now).toISOString();
  const run = new Map();
  for (const [organizer, pages] of Object.entries(schedules)) {
    const nights = [];
    for (const url of pages) {
      const html = await read({ url, format: 'html', city: 'Las Vegas', state: 'NV', country: 'US', timezone: 'America/Los_Angeles' }, run).catch(() => null);
      if (html === null) counts.unread += 1; else nights.push(...scheduleNights(html, now));
    }
    if (!nights.length) continue;
    const { data, error } = await db.from('pnm_game_imports').select('id,name,city,source_id,pnm_game_contacts!inner(organizer)')
      .eq('pnm_game_contacts.organizer', organizer).in('status', ['published', 'review']).gt('expires_at', stamp).limit(1000);
    if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
    const alive = data.filter((game) => onSchedule(nights, game));
    const open = new Set(data.filter((game) => !alive.includes(game)).map((game) => game.source_id));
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
  }
  return counts;
}

const RECHECK_AFTER = 14 * 86400000;
// A month of daily runs reads far more pages than are listed, inside the job's own time.
const PER_RUN = 40;
const TIME = 80000;
/**
 * Opens the pages read longest ago and keeps the games they still advertise. A page
 * that refuses us, moved or dropped the game keeps its listing only until its own end
 * date, when staff see it under Expired. Nothing is published, changed or removed here.
 */
export async function recheckFoundGames(db, { now = Date.now(), read = readSource, clockNow = Date.now } = {}) {
  const counts = { kept: 0, unconfirmed: 0 };
  const { data, error } = await db.from('pnm_game_sources').select('id,url,format,city,state,country,timezone,enabled,last_run')
    .eq('enabled', true).eq('read_by', 'person').lt('last_run', new Date(now - RECHECK_AFTER).toISOString())
    .order('last_run', { ascending: true }).order('id').limit(PER_RUN);
  if (error || !Array.isArray(data)) throw Error('Discovery Registry Unavailable');
  const run = new Map();
  const stamp = new Date(now).toISOString();
  const stop = clockNow() + TIME;
  for (const source of data) {
    // The rest keep their place at the head of tomorrow's line.
    if (clockNow() > stop) break;
    // A social page answers a robot with a sign-in screen, which proves nothing.
    const html = SHARED_PAGES.test(new URL(source.url).hostname) ? null : await read(source, run).catch(() => null);
    const { data: games, error: failed } = await db.from('pnm_game_imports').select('id,name').eq('source_id', source.id)
      .in('status', ['published', 'review']).gt('expires_at', stamp).limit(200);
    if (failed) throw failed;
    const alive = html ? games.filter((game) => stillAdvertised(html, game.name)) : [];
    for (const game of alive) {
      const { error: refused } = await db.from('pnm_game_imports').update({ last_seen_at: stamp, expires_at: new Date(now + LIFE).toISOString() })
        .eq('id', game.id).in('status', ['published', 'review']);
      if (refused) throw refused;
    }
    counts.kept += alive.length;
    counts.unconfirmed += games.length - alive.length;
    const { error: unsaved } = await db.from('pnm_game_sources').update({ last_run: stamp, failed: !alive.length }).eq('id', source.id);
    if (unsaved) throw unsaved;
  }
  return counts;
}
