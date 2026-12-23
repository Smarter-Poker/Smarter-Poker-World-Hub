import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-near-me.mjs';
import facts from '../../src/content/product/facts/poker-near-me.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useVenueStats, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';

function PokerNearMeFeaturePage() {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const { label: roomLabel, stateCount } = useVenueStats();
  const features = [
    {
      title: `${roomLabel} Poker Venues`,
      description: 'Directory Of Legal Casino Cardrooms And Poker Venues Across The United States With Contact Details And Hours.',
    },
    {
      title: '800+ Weekly Tournaments',
      description: 'Start Times And Buy-Ins, With Guarantees And Blind Structures Where The Venue Publishes Them.',
    },
    {
      title: 'Tours And Series',
      description: 'Dates, Events And Buy-Ins For WSOP, WPT, RunGood, MSPT And Other Series.',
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

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Poker Directories',
    headers: ['Feature', 'Smarter.Poker Near Me', 'PokerAtlas', 'Bravo Poker Live'],
    rows: [
      ['Pricing', facts.price, 'Freemium / Monthly Fees', 'High Casino Contract Fees'],
      ['No App Download Needed', '100% In Any Web Browser', 'App Store Download Required', 'App Store Download Required'],
      ['Tournament Coverage', '800+ Listed Weekly', 'User & Room Dependent', 'Casino Input Dependent'],
      ['Integrated AI Coach', 'Hand Replay Free; Leak Audits Paid', 'None', 'None'],
      ['Cardroom Management Sync', 'Native Club Commander', 'Separate Atlas Clock', 'Proprietary Hardware Only'],
      ['Multi-Platform Sync', 'Web, iPhone, iPad, Android, PC', 'iOS & Android App Only', 'iOS & Android App Only'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Search By City or State',
      description: 'Find Every Legal Cardroom, Casino, And Home Poker Club Operating Within Driving Distance.',
    },
    {
      step: '2',
      title: 'Inspect Cash Games & Tournaments',
      description: 'Check The Games, Stakes, Start Times And Buy-Ins A Room Has Published.',
    },
    {
      step: '3',
      title: 'Go And Play',
      description: 'Open Directions, Play Your Session, Then Replay A Tricky Hand Free When You Are Done.',
    },
  ];

  const faqs = [
    {
      question: 'How Many Poker Rooms Are Listed on Smarter.Poker?',
      answer: `Smarter.Poker Lists ${roomLabel} Legal Poker Venues Across ${stateCount} US States.`,
    },
    {
      question: 'Are Tournament Schedules Updated in Real Time?',
      answer: 'Schedules Come From What Venues And Series Publish: 800+ Tournaments A Week Plus Major Tours. A Room Can Change A Start Time, So Call Before You Travel.',
    },
    {
      question: 'Does Smarter.Poker Charge Cardrooms or Players For Listings?',
      answer: facts.answer,
    },
  ];

  return (
    <FeatureLanderLayout
      title="Live Poker Rooms and Cardroom Directory"
      metaTitle="Live Poker Rooms and Cardroom Directory | Smarter.Poker"
      description={`Discover ${roomLabel} Legal Poker Rooms, Cardrooms, And 800+ Weekly Tournaments, With Cash Game Stakes, Series Dates, Hours And Phone Numbers.`}
      canonical="/features/poker-near-me"
      gaps={gaps}
      badgeText={`${roomLabel} Venues & 800+ Weekly Tournaments`}
      primaryCtaText="Explore Poker Near Me"
      primaryCtaHref="/hub/poker-near-me/lobby"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-near-me.md"
      markdownUrl="https://smarter.poker/features/poker-near-me.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={faqs}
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
    // The room counts state one live read (snapshot fallback), as /api/ai/facts does.
    const mdContent = await renderWithLiveVenueStats(renderPokerNearMeMarkdown);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: { venueStats: await getVenueStatsProps() },
  };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PokerNearMeFeaturePage);
