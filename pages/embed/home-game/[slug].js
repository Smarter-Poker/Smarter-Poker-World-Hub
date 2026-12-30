/**
 * /embed/home-game/[slug]: a host's upcoming games, for an iframe on their own site.
 *
 * Shows exactly what publishedHomeSchedule publishes (the webcal feed's rule): a
 * private, paused, inactive or unlisted group is a 404 here on the next request.
 * Never cached, so pausing the listing takes effect at once. No session is read,
 * no cookie is set, and no address, player or host identity is in the page.
 */
import Head from 'next/head';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { addPublicHomeGameSeatCounts, publishedHomeSchedule } from '../../../src/lib/home-games/publicScheduleServer.mjs';
import { scheduleEmbedView } from '../../../src/lib/home-games/scheduleEmbed.mjs';

export async function getServerSideProps({ params, res }) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  const slug = String(params?.slug || '').trim();
  if (!slug || slug.length > 120) return { notFound: true };
  try {
    const db = createClient();
    const publication = await publishedHomeSchedule(db, slug);
    if (!publication) return { notFound: true };
    const events = await addPublicHomeGameSeatCounts(db, publication.events);
    return { props: { schedule: scheduleEmbedView({ group: publication.group, events }) } };
  } catch {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    return { props: { schedule: null } };
  }
}

const link = { display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', borderRadius: 10, fontWeight: 700,
  color: '#fff', textDecoration: 'none', border: '1px solid #8099b6', background: 'linear-gradient(#234564,#0b1b33)' };

export default function HomeGameScheduleEmbed({ schedule }) {
  const page = schedule && `https://smarter.poker/hub/home-games/${encodeURIComponent(schedule.slug)}`;
  return <>
    <Head>
      <title>{schedule ? `${schedule.name} Schedule | Smarter.Poker` : 'Home Game Schedule | Smarter.Poker'}</title>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex, follow" />
      {page && <link rel="canonical" href={page} />}
    </Head>
    <main style={{ minHeight: '100vh', boxSizing: 'border-box', padding: 14, background: '#060d1a', color: '#e1f1ff',
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif', overflowWrap: 'anywhere' }}>
      {!schedule ? <p role="status">This Schedule Is Temporarily Unavailable. Please Try Again.</p> : <>
        <h1 style={{ margin: 0, fontSize: 20, color: '#fff' }}>{schedule.name}</h1>
        {schedule.area && <p style={{ margin: '4px 0 12px', color: '#9fdcff' }}>{schedule.area}</p>}
        {schedule.games.length === 0 && <p>No Upcoming Games Scheduled Yet.</p>}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
          {schedule.games.map((game) => <li key={game.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center',
            justifyContent: 'space-between', padding: 12, borderRadius: 12, border: '1px solid #456582', background: '#091a31' }}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ color: '#fff' }}>{game.title}</strong>
              <div>{game.when}</div>
              <div style={{ color: '#9fdcff' }}>{[game.details, game.seats].filter(Boolean).join(' · ')}</div>
            </div>
            {game.open && <a style={link} href={`${page}?seatEvent=${encodeURIComponent(game.id)}`} target="_blank" rel="noopener noreferrer">Request A Seat</a>}
          </li>)}
        </ul>
        <p style={{ margin: '14px 0 0', fontSize: 13 }}>
          Contact The Host Directly For The Address. <a style={{ color: '#86daff' }} href={page} target="_blank" rel="noopener noreferrer">View On Smarter.Poker</a>
        </p>
      </>}
    </main>
  </>;
}
