import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/home-poker-games.mjs';
import facts from '../../src/content/product/facts/home-poker-games.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function HomePokerGamesPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Home Game Directories',
    headers: ['Feature', 'Smarter.Poker', 'Meetup', 'HomePokerGames'],
    rows: [
      ['Pricing', facts.price, 'Monthly Organizer Fees', 'Basic Free Directory'],
      ['Host Verification Badges', 'Phone-Confirmed Host Badge', 'Self-Reported Profiles', 'Unverified Forum Posts'],
      ['Integrated Blind Clocks', 'Built-In Tournament Clock', 'None', 'None'],
      ['Automated Two-Way SMS', 'App Notifications For Seats', 'Email Notifications Only', 'Email Only'],
      ['Integrated AI Coach', 'Hand Replay Free; Leak Audits Paid', 'None', 'None'],
      ['Platform Availability', 'Web, iPhone, iPad, Android, PC', 'Website & Mobile App', 'Desktop Website Only'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Find A Game',
      description: 'Search By City Or State And Open A Listing.',
    },
    {
      step: '2',
      title: 'Read The Details',
      description: 'Check The Stakes, Format, Schedule And House Rules.',
    },
    {
      step: '3',
      title: 'Ask For A Seat',
      description: 'Send A Request Or Join The Waitlist, And Get A Notification When The Host Answers.',
    },
  ];

  const faqs = [
    {
      question: 'How Do I Find Safe Home Poker Games Near Me?',
      answer: 'Look For The Verified Host Badge, Which Means The Host Confirmed A Phone Number. It Is Not An Identity Check, So Talk To The Host First And Bring A Friend To A New Game.',
    },
    {
      question: 'Is There Any Fee To List Or Join A Home Game?',
      answer: facts.answer,
    },
    {
      question: 'Can Hosts Manage Waitlists And Blind Clocks On Smarter.Poker?',
      answer: 'Yes. Hosts Get A Roster, Seat Requests, A Waitlist, A Tournament Clock And Blind Structures. Players Get App Notifications.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Home Poker Game Directory & Host Tools"
      metaTitle="Home Poker Game Directory & Host Tools | Smarter.Poker"
      description="Find Home Poker Games By City And State, See Stakes And House Rules, Ask For A Seat, And Host Your Own Game Free With A Waitlist And Clock."
      canonical="/features/home-poker-games"
      gaps={gaps}
      badgeText="Free For Hosts And Players"
      primaryCtaText="Explore Home Poker Games"
      primaryCtaHref="/hub/home-games"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/home-poker-games.md"
      markdownUrl="https://smarter.poker/features/home-poker-games.md"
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
    const { renderHomeGamesMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderHomeGamesMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  // FeatureLanderLayout states this read (venueStatsContext).
  return {
    props: { venueStats: await getVenueStatsProps() },
  };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(HomePokerGamesPage);
