// The host's schedule on their own website: pages/embed/home-game/[slug].js.
import { gameStart } from './playerSchedule.mjs';

const TITLE = 'Home Game Schedule';

export function scheduleEmbedCode(slug) {
  if (typeof slug !== 'string' || !/^[a-z0-9_-]{1,120}$/i.test(slug)) return '';
  const attributes = [`src="https://smarter.poker/embed/home-game/${slug}"`, `title="${TITLE}"`,
    'width="100%"', 'height="480"', 'loading="lazy"', 'style="border:0;border-radius:12px"'];
  return `<iframe ${attributes.join(' ')}></iframe>`;
}

/** The only fields the embedded page receives, from publishedHomeSchedule with seat counts. */
export function scheduleEmbedView({ group, events }) {
  return {
    slug: group.slug,
    name: group.name || 'Home Game',
    area: [group.city, group.state].filter(Boolean).join(', '),
    games: events.map((event) => ({
      id: event.id,
      title: event.title || 'Poker Night',
      when: new Date(gameStart(event, group.timezone)).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: event.timezone || group.timezone || 'America/Chicago', timeZoneName: 'short' }),
      details: [event.game_type ? String(event.game_type).toUpperCase() : '', event.stakes || ''].filter(Boolean).join(' · '),
      seats: event.rsvp_closed ? 'Seat Requests Closed'
        : event.max_players > 0 ? (event.rsvp_seats >= event.max_players ? 'Waitlist Open' : `${event.max_players - event.rsvp_seats} Open ${event.max_players - event.rsvp_seats === 1 ? 'Seat' : 'Seats'}`)
          : '',
      open: !event.rsvp_closed,
    })),
  };
}
