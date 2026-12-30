// Export only public identity fields. No cover photo, free-form game notes,
// host details, member lists, unverified dates or location coordinates.
import { publicPosterUrl, posterFromProfile, posterTextSafe } from './publicPoster.mjs';
import { listingTextProblem } from './listingText.mjs';
import { gameStart } from './playerSchedule.mjs';

export const sizes = Object.freeze({
  Story: [1080, 1920],
  Flyer: [1200, 1500],
  Post: [1080, 1080],
  Badge: [1600, 1600],
});

export function safeCampaignText(value) {
  if (typeof value !== 'string') return '';
  const normalized = value.normalize('NFKC').trim();
  if (!posterTextSafe(normalized) || listingTextProblem(normalized) ||
    /[\p{Cc}\p{Cf}@]|\b(?:invite|passcode|password|apartment|suite|unit|buzz|door|entry|gate|www\.)\b|\d{6}|\d+\.\d{3,}|(?:\d[\s().+-]*){7,}|[a-z0-9]+\.[a-z]{2,}/iu.test(normalized)) return '';
  return normalized.replace(/\s+/gu,' ');
}

export function campaignProfile(body, groupId, url, now = Date.now()) {
  const data = body?.data;
  const room = data?.group;
  if (body?.success !== true || !groupId || room?.id !== groupId || room.is_private ||
      room.is_active === false || data.page?.is_public === false ||
      data.page?.home_listing?.paused || !Array.isArray(data.upcoming_games) ||
      publicPosterUrl(url) !== url || !data.page?.slug ||
      url !== 'https://smarter.poker/hub/home-games/' + data.page.slug) return null;
  const name = safeCampaignText(room.name);
  if (!name || name.length > 64) return null;
  const city = safeCampaignText(data.page.city);
  const state = safeCampaignText(data.page.state);
  const printable = posterFromProfile({
    group: { name, default_game_type: safeCampaignText(room.default_game_type), default_stakes: safeCampaignText(room.default_stakes) },
    page: { city: /\d/.test(city) ? '' : city, state: /\d/.test(state) ? '' : state },
  });
  const next = data.upcoming_games.filter(game => game?.status === 'confirmed' &&
    game.start_time && game.timezone && gameStart(game) > now)
    .sort((a,b) => gameStart(a) - gameStart(b))[0];
  const when = next ? new Date(gameStart(next)).toLocaleString('en-US',{
    weekday:'short', month:'short', day:'numeric', year:'numeric', hour:'numeric',
    minute:'2-digit', timeZone:next.timezone, timeZoneName:'short',
  }) : '';
  const format = next ? [safeCampaignText(next.game_type),safeCampaignText(next.stakes)].filter(Boolean).join(' · ') : printable.format;
  return { name, area:printable.area, format:format.length <= 54 ? format : '', url, when };
}

export function campaignCaption(profile) {
  return [profile.name, profile.area, profile.when, profile.format,
    'Contact The Host Directly For The Address.', profile.url].filter(Boolean).join('\n');
}

// The same verified fields and nothing else, laid out for where hosts announce.
export function campaignEmail(profile) {
  return [`Subject: ${profile.name}${profile.when ? ' · ' + profile.when : ''}`, '', 'Hi Everyone,', '',
    profile.when ? `${profile.name} Has A Game Coming Up.` : `${profile.name} Is On Smarter.Poker.`, '',
    ...[profile.when && 'When: ' + profile.when, profile.format && 'Game: ' + profile.format, profile.area && 'Area: ' + profile.area].filter(Boolean), '',
    'See Open Seats And Request Yours:', profile.url, '',
    'Contact Me Directly For The Address. Please Do Not Send Money Ahead Of The Game.'].join('\n');
}

// Discord reads * _ ~ ` | > and leading # as formatting, so names keep their own characters.
const discordText = value => value.replace(/[\\*_~`|>#]/g, '\\$&');
export function campaignDiscord(profile) {
  return [`**${discordText(profile.name)}**`, ...[profile.when, profile.format, profile.area].filter(Boolean).map(discordText),
    'Contact The Host Directly For The Address.', `Request A Seat: <${profile.url}>`].join('\n');
}

export async function verifyCampaign(groupId, url, signal) {
  if (signal.aborted) return null;
  if (!groupId || publicPosterUrl(url) !== url || !url?.startsWith('https://smarter.poker/hub/home-games/')) return null;
  const res = await fetch('/api/public/home-games/' + url.split('/').pop() + '?preview=1',
    {credentials:'omit',cache:'no-store',signal});
  if (!res.ok || signal.aborted) return null;
  const body = await res.json();
  return signal.aborted ? null : campaignProfile(body,groupId,url);
}
