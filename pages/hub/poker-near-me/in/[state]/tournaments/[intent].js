import { sparseIntentResponse } from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';
/**
 * "Daily Poker Tournaments Under $100 In <State>" and "Poker Tournaments
 * This Weekend In <State>" (src/lib/poker-near-me/intentPages.mjs). 404
 * below the tournament floor; 503 when the schedule could not be read.
 */
import PokerNearMeIntentPage, { SparseIntentPage } from '../../../../../../src/components/poker-near-me/PokerNearMeIntentPage';
import { resolveStateSlug } from '../../../../../../src/lib/poker-near-me/locationPages';
import {
  STATE_TOURNAMENT_INTENTS,
  intentWindowWords,
  roomCount,
  stateTournamentPagePath,
  tournamentPageQualifies,
  tournamentPageTitle,
  tournamentsForIntent,
} from '../../../../../../src/lib/poker-near-me/intentPages.mjs';
import {
  fetchIntentRows,
  intentRelatedLinks,
  publicTournamentRow,
  requestOrigin,
  intentWindowDates,
} from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const state = resolveStateSlug(params?.state);
  const intent = String(params?.intent || '');
  if (!state || !STATE_TOURNAMENT_INTENTS.includes(intent)) return { notFound: true };
  const canonicalPath = stateTournamentPagePath(state.code, intent);
  if (`/hub/poker-near-me/in/${params.state}/tournaments/${intent}` !== canonicalPath) {
    return { redirect: { destination: canonicalPath, permanent: true } };
  }
  const dates = intentWindowDates(intent);
  if (dates.length === 0) return { notFound: true };
  const origin = requestOrigin(req);
  const { complete, rows } = await fetchIntentRows({ origin, dates, state: state.code, budgetOnly: intent === 'under-100' });
  const tournaments = tournamentsForIntent(rows, { state: state.code, intent, dates, now: new Date() });
  const qualifies = tournamentPageQualifies(tournaments);
  if (!qualifies && complete) return sparseIntentResponse(res, state);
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

export default function StateTournamentIntentPage({ sparse, state, intent, tournaments, related, unavailable }) {
  if (sparse) return <SparseIntentPage state={state} />;
  const title = tournamentPageTitle(intent, state.name);
  const rooms = roomCount(tournaments);
  const window = intentWindowWords(intent);
  return (
    <PokerNearMeIntentPage
      title={title}
      description={`${tournaments.length} Live Poker Tournaments ${intent === 'under-100' ? 'With A Buy-In Of $100 Or Less ' : ''}At ${rooms} ${state.name} Poker Rooms ${window}, With Start Times, Buy-Ins, And Room Details.`}
      canonical={`https://smarter.poker${stateTournamentPagePath(state.code, intent)}`}
      geoRegion={`US-${String(state.code).toUpperCase()}`}
      geoPlacename={state.name}
      summary={unavailable
        ? 'The Tournament Schedule Is Temporarily Unavailable. Please Check Back Shortly.'
        : `${tournaments.length} Tournaments At ${rooms} ${rooms === 1 ? 'Room' : 'Rooms'} ${window}, From The Schedules Each Room Publishes.`}
      breadcrumbs={[
        { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
        { name: 'United States', href: '/hub/poker-near-me/in' },
        { name: state.name, href: `/hub/poker-near-me/in/${state.slug}` },
        { name: title, href: stateTournamentPagePath(state.code, intent) },
      ]}
      tournaments={tournaments}
      related={related}
    />
  );
}
