/**
 * "Daily Poker Tournaments Under $100 In <State>" and "Poker Tournaments
 * This Weekend In <State>". Under $100 still 404s below its floor. This
 * weekend stays live with upcoming events or the state's rooms.
 */
import PokerNearMeIntentPage from '../../../../../../src/components/poker-near-me/PokerNearMeIntentPage';
import { resolveStateSlug } from '../../../../../../src/lib/poker-near-me/locationPages';
import {
  STATE_TOURNAMENT_INTENTS,
  roomCount,
  stateTournamentPagePath,
  tournamentPageQualifies,
  tournamentPageTitle,
  tournamentsForIntent,
} from '../../../../../../src/lib/poker-near-me/intentPages.mjs';
import {
  budgetWindowDates,
  fetchIntentRows,
  intentRelatedLinks,
  publicTournamentRow,
  requestOrigin,
  weekendWindowDates,
} from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';
import { loadWeekendTournamentPage } from '../../../../../../src/lib/seo/loadWeekendTournamentPage.mjs';
import { weekendEventJsonLd } from '../../../../../../src/lib/seo/weekendTournamentPages.mjs';
import { SIGNUP_DIAMONDS_SENTENCE } from '../../../../../../src/lib/seo/round3Copy.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const state = resolveStateSlug(params?.state);
  const intent = String(params?.intent || '');
  if (!state || !STATE_TOURNAMENT_INTENTS.includes(intent)) return { notFound: true };
  const canonicalPath = stateTournamentPagePath(state.code, intent);
  if (`/hub/poker-near-me/in/${params.state}/tournaments/${intent}` !== canonicalPath) {
    return { redirect: { destination: canonicalPath, permanent: true } };
  }

  if (intent === 'this-weekend') {
    const loaded = await loadWeekendTournamentPage({ stateSlug: params?.state });
    if (loaded.notFound) return { notFound: true };
    res.setHeader('Cache-Control', loaded.unavailable
      ? 'no-store'
      : 'public, s-maxage=3600, stale-while-revalidate=3600');
    return {
      props: {
        state: loaded.state,
        intent,
        tournaments: loaded.content?.tournaments || [],
        rooms: loaded.content?.rooms || loaded.rooms || [],
        mode: loaded.content?.mode || 'rooms',
        related: [],
        unavailable: Boolean(loaded.unavailable),
      },
    };
  }

  const dates = budgetWindowDates();
  if (dates.length === 0) return { notFound: true };
  const origin = requestOrigin(req);
  const { complete, rows } = await fetchIntentRows({ origin, dates, state: state.code, budgetOnly: true });
  const tournaments = tournamentsForIntent(rows, { state: state.code, intent, dates });
  const qualifies = tournamentPageQualifies(tournaments);
  if (!qualifies && complete) return { notFound: true };
  const publicRows = complete ? tournaments.map(publicTournamentRow) : [];
  const related = await intentRelatedLinks({ origin, state, excludePath: canonicalPath });

  res.setHeader('Vary', 'Accept');
  if (!complete) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '120');
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
  }

  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested = acceptHeader.includes('text/markdown') || query?.format === 'md' || String(req?.url || '').includes('format=md');
  if (isMarkdownRequested && complete) {
    const { renderIntentPageMarkdown } = await import('../../../../../../src/lib/seo/markdownIngestion.mjs');
    const title = tournamentPageTitle(intent, state.name);
    const rooms = roomCount(publicRows);
    const md = renderIntentPageMarkdown({
      title,
      description: `${publicRows.length} Live Poker Tournaments At ${rooms} ${state.name} Poker Rooms.`,
      canonicalUrl: `https://smarter.poker${canonicalPath}`,
      kind: 'tournaments',
      tournaments: publicRows,
      related,
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.write(md);
    res.end();
    return { props: {} };
  }

  return {
    props: {
      state,
      intent,
      tournaments: publicRows,
      related,
      unavailable: !complete,
    },
  };
}

export default function StateTournamentIntentPage({ state, intent, tournaments = [], rooms = [], related = [], unavailable, mode }) {
  const title = tournamentPageTitle(intent, state.name);
  const roomTotal = roomCount(tournaments);
  const window = intent === 'under-100' ? 'In The Next Seven Days' : 'This Friday To Sunday';
  const summary = unavailable
    ? 'The Tournament Schedule Is Temporarily Unavailable. Please Check Back Shortly.'
    : intent === 'this-weekend' && mode !== 'weekend'
      ? (mode === 'upcoming'
        ? `No Published Tournament Is On File For ${state.name} This Weekend. These Upcoming Tournaments Are The Next Events Rooms Have Published. ${SIGNUP_DIAMONDS_SENTENCE}`
        : `No Published Tournament Is On File For ${state.name} Right Now. These Are The Listed Rooms In This State. ${SIGNUP_DIAMONDS_SENTENCE}`)
      : `${tournaments.length} Tournaments At ${roomTotal} ${roomTotal === 1 ? 'Room' : 'Rooms'} ${window}, From The Schedules Each Room Publishes.`;
  return (
    <>
      <PokerNearMeIntentPage
        title={title}
        description={`${tournaments.length} Live Poker Tournaments ${intent === 'under-100' ? 'With A Buy-In Of $100 Or Less ' : ''}At ${roomTotal} ${state.name} Poker Rooms ${window}, With Start Times, Buy-Ins, And Room Details.`}
        canonical={`https://smarter.poker${stateTournamentPagePath(state.code, intent)}`}
        geoRegion={`US-${String(state.code).toUpperCase()}`}
        geoPlacename={state.name}
        summary={summary}
        breadcrumbs={[
          { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
          { name: 'United States', href: '/hub/poker-near-me/in' },
          { name: state.name, href: `/hub/poker-near-me/in/${state.slug}` },
          { name: title, href: stateTournamentPagePath(state.code, intent) },
        ]}
        tournaments={tournaments}
        rooms={intent === 'this-weekend' && tournaments.length === 0 ? rooms : null}
        related={related}
      />
      {intent === 'this-weekend' && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': weekendEventJsonLd(tournaments, `https://smarter.poker${stateTournamentPagePath(state.code, intent)}`),
            }).replace(/</g, '\\u003c'),
          }}
        />
      )}
    </>
  );
}
