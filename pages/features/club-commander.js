import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/club-commander.mjs';
import facts from '../../src/content/product/facts/club-commander.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function ClubCommanderFeaturePage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker Club Commander vs. Legacy Card Room Systems',
    headers: ['Feature', 'Smarter.Poker Club Commander', 'Bravo Poker Live', 'PokerAtlas'],
    rows: [
      ['Modern Cloud Web UI', '100% Responsive Web & Mobile Touch', 'Legacy Windows Desktop Client', 'Mixed Legacy Web'],
      ['Two-Way Player SMS', 'Included, With A Monthly Text Allowance', 'Requires Proprietary Hardware', 'Separate Add-On Fee'],
      ['TV Screen Broadcasting', 'Any Smart TV Browser URL', 'Requires Proprietary Box', 'Custom Hardware Required'],
      ['Free Tier For Home Games', facts.price, 'Enterprise Contracts Only ($$$)', 'Enterprise Contracts Only ($$$)'],
      ['Integrated Player Solvers', 'Free Smarter.Poker Study Tools For Players', 'None', 'None'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Create Your Room',
      description: 'Choose A Plan, Then Add Your Games, Stakes And Tables.',
    },
    {
      step: '2',
      title: 'Open The List',
      description: 'Let Players Add Themselves From Their Phones. Charity And Club Plans Can Also Open A TV Display In Any Smart TV Browser.',
    },
    {
      step: '3',
      title: 'Seat Players And Run Tournaments',
      description: 'Text Players When A Seat Opens And Run The Clock From A Tablet.',
    },
  ];

  const faqs = [
    {
      question: 'What Is Club Commander?',
      answer: 'Club Commander Is Smarter.Poker\'s Poker Room Software. It Runs Waitlists, Tournament Clocks, Text Alerts And TV Displays In A Browser.',
    },
    {
      question: 'How Much Does Club Commander Cost?',
      answer: facts.answer,
    },
    {
      question: 'Can I Use Club Commander For A Home Game Or Private Club?',
      answer: facts.homeGameAnswer,
    },
    {
      question: 'Do I Need Special Hardware To Display Waitlists On A TV?',
      answer: 'No. Any Smart TV Or Streaming Device With A Web Browser Can Open A Display. Displays Come With The Charity And Club Plans.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Club Commander Live Poker Room Management System"
      metaTitle="Club Commander Live Poker Room Management System | Smarter.Poker"
      description="Poker Room Software With Live Waitlists, Tournament Clocks, TV Displays And Player Text Alerts. Free For Players; Rooms Pay A Monthly Plan After A $1 First Month."
      canonical="/features/club-commander"
      gaps={gaps}
      badgeText="First Month $1"
      primaryCtaText="Launch Club Commander"
      primaryCtaHref="/hub/commander"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/club-commander.md"
      markdownUrl="https://smarter.poker/features/club-commander.md"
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
    const { renderClubCommanderMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderClubCommanderMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }
  setPublicSeoHtmlCache(res);
  // FeatureLanderLayout states this read (venueStatsContext).
  return { props: { venueStats: await getVenueStatsProps() } };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(ClubCommanderFeaturePage);
