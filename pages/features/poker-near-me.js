import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-near-me.mjs';
import comparison from '../../src/content/compare/tables/poker-near-me.mjs';
import facts from '../../src/content/product/facts/poker-near-me.mjs';
import {
  POKER_NEAR_ME_FAQS,
  POKER_NEAR_ME_INTRO,
  POKER_NEAR_ME_RELATED,
} from '../../src/content/seo/discoveryFeatureCopy.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useVenueStats, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { getTournamentStatsProps } from '../../src/lib/server/tournamentStats.mjs';
import { WEEKLY_TOURNAMENT_LABEL } from '../../src/lib/research/tournamentDirectoryFacts.mjs';

function PokerNearMeFeaturePage({ locationCoverage = null, tournamentStats = null }) {
  const { label: roomLabel, stateCount } = useVenueStats();
  const weeklyLabel = tournamentStats?.label || WEEKLY_TOURNAMENT_LABEL;
  const features = [
    {
      title: `${roomLabel} Poker Venues`,
      description: 'Directory Of Legal Casino Cardrooms And Poker Venues Across The United States With Contact Details And Hours.',
    },
    {
      title: `${weeklyLabel} Weekly Tournaments`,
      description: 'Start Times And Buy Ins, With Guarantees And Blind Structures Where The Venue Publishes Them.',
    },
    {
      title: 'Tours And Series',
      description: 'Dates, Events And Buy Ins For WSOP, WPT, RunGood, MSPT And Other Series.',
    },
    {
      title: 'Cash Stakes And Waitlists',
      description: 'See The Stakes A Room Spreads. Where A Room Runs Club Commander, You Can Also Join Its Waitlist.',
    },
    {
      title: 'Map And Directions',
      description: 'Find Rooms Around You, Then Open Directions In Your Maps App.',
    },
    facts.feature,
  ];

  const howItWorks = [
    {
      step: '1',
      title: 'Search By City Or State',
      description: 'Find Every Legal Cardroom, Casino And Poker Club Operating Within Driving Distance.',
    },
    {
      step: '2',
      title: 'Inspect Cash Games And Tournaments',
      description: 'Check The Games, Stakes, Start Times And Buy Ins A Room Has Published.',
    },
    {
      step: '3',
      title: 'Go And Play',
      description: 'Open Directions, Play Your Session, Then Replay A Tricky Hand Free When You Are Done.',
    },
  ];

  const faqs = POKER_NEAR_ME_FAQS.map((faq) => (
    faq.question === 'How Many Poker Rooms Are Listed On Smarter.Poker?'
      ? { ...faq, answer: `Smarter.Poker Lists ${roomLabel} Legal Poker Venues Across ${stateCount} US States.` }
      : faq
  ));

  return (
    <FeatureLanderLayout
      title="Live Poker Rooms And Cardroom Directory"
      metaTitle="Live Poker Rooms And Cardroom Directory | Smarter.Poker"
      description={`Discover ${roomLabel} Legal Poker Rooms, Cardrooms, And ${weeklyLabel} Weekly Tournaments, With Cash Game Stakes, Series Dates, Hours And Phone Numbers.`}
      intro={POKER_NEAR_ME_INTRO}
      canonical="/features/poker-near-me"
      gaps={gaps}
      badgeText={`${roomLabel} Venues And ${weeklyLabel} Weekly Tournaments`}
      primaryCtaText="Explore Poker Near Me"
      primaryCtaHref="/hub/poker-near-me/lobby"
      secondaryCtaText="View Plain Text Spec"
      secondaryCtaHref="/features/poker-near-me.md"
      markdownUrl="https://smarter.poker/features/poker-near-me.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={faqs}
      relatedLinks={POKER_NEAR_ME_RELATED}
      locationCoverage={locationCoverage}
    />
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderPokerNearMeMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const { renderWithLiveVenueStats } = await import('../../src/lib/server/venueStats.mjs');
    const mdContent = await renderWithLiveVenueStats(renderPokerNearMeMarkdown);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  let locationCoverage = { venueCount: 0, states: [], cities: [] };
  try {
    const { fetchPokerVenueLocation } = await import('../../src/lib/poker-near-me/locationPages');
    const { pokerNearMeLocationCoverage } = await import('../../src/lib/seo/pokerNearMeLocationCoverage.mjs');
    const result = await fetchPokerVenueLocation({});
    locationCoverage = pokerNearMeLocationCoverage(result.venues || []);
  } catch (_) {
    locationCoverage = { venueCount: 0, states: [], cities: [] };
  }
  return {
    props: {
      venueStats: await getVenueStatsProps(),
      tournamentStats: await getTournamentStatsProps(),
      locationCoverage,
    },
  };
}

export default withPageVenueStats(PokerNearMeFeaturePage);
