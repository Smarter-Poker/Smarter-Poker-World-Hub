import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/private-poker-clubs.mjs';
import facts from '../../src/content/product/facts/private-poker-clubs.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PrivatePokerClubsFeaturePage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Private Poker Club Apps',
    headers: ['Feature', 'Smarter.Poker Arena', 'PokerBros', 'PPPoker'],
    rows: [
      ['Platform Cost', facts.price, 'Costly Diamond Purchases', 'Costly Diamond Purchases'],
      ['No App Download Needed', '100% In Any Web Browser', 'Native App Required', 'Native App Required'],
      ['Table Video Calls', 'Voice Chat At The Table', 'None', 'None'],
      ['Rakeback Audit Logs', 'Recorded In The Club Ledger', 'Manual Spreadsheets', 'Manual Spreadsheets'],
      ['Integrated AI Coach', 'Hand Replay Free; Leak Audits Paid', 'None', 'None'],
      ['Platform Availability', 'Web, iPhone, iPad, Android, PC', 'Mobile App Only', 'Mobile App Only'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Create Your Club',
      description: 'Choose A Name, Then Set Up A Cash Game Or Tournament.',
    },
    {
      step: '2',
      title: 'Invite Players Or Join A Union',
      description: 'Share Your Club Link, Or Join A Union So Members Of Several Clubs Can Play Together.',
    },
    {
      step: '3',
      title: 'Open The Tables',
      description: 'Deal Your Own Mix Of Games. Players Can Use Text Or Voice Chat At The Table.',
    },
  ];

  const faqs = [
    {
      question: 'How Much Does It Cost To Create A Poker Club On Smarter.Poker?',
      answer: facts.answer,
    },
    {
      question: 'Can Multiple Poker Clubs Form A Union?',
      answer: 'Yes. Clubs In A Union Share Tables And Tournaments, And Each Club Keeps Its Own Cashier.',
    },
    {
      question: 'Do Club Members Need To Download An App To Play?',
      answer: 'No. Club Arena Runs In Safari, Chrome, Firefox And Edge On Phones And Computers.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Private Poker Clubs and Union Hosting"
      metaTitle="Private Poker Clubs and Union Hosting | Smarter.Poker"
      description="Host Private Poker Clubs And Unions With Cash Games, Tournaments, Agents, Rakeback Records And Table Voice Chat. Free To Create And Join."
      canonical="/features/private-poker-clubs"
      gaps={gaps}
      badgeText="Free To Create And Join"
      primaryCtaText="Launch Club Arena"
      primaryCtaHref="/hub/club-arena"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/private-poker-clubs.md"
      markdownUrl="https://smarter.poker/features/private-poker-clubs.md"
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
    const { renderPrivatePokerClubsMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPrivatePokerClubsMarkdown();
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
export default withPageVenueStats(PrivatePokerClubsFeaturePage);
