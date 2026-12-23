import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-trivia.mjs';
import facts from '../../src/content/product/facts/poker-trivia.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerTriviaPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Poker Trivia Apps',
    headers: ['Feature', 'Smarter.Poker', 'Poker Trainer', 'Mobile Quiz Apps'],
    rows: [
      ['Pricing', facts.price, '$4.99 / Month', 'Pay For Lives / Energy'],
      ['Question Bank Size', '10,000+ Questions', '< 500 Questions', 'Generic Surface Questions'],
      ['GTO Math & Odds Drills', 'ICM, Cash, Tournament And GTO Rooms', 'Basic Charts Only', 'Rules Only'],
      ['Live Multiplayer Duels', '1v1 Battles And Friend Challenges', 'Turn-Based Only', 'Delayed Bot Matches'],
      ['No Forced Video Ads', 'No Forced Video Ads', 'Banner Ads', '30-Second Forced Video Ads'],
      ['Device Support', 'Web, iPhone, iPad, Android, PC', 'Mobile Only', 'Mobile Only'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Pick A Room',
      description: 'Start With A Free Room, Or Enter A Strategy Or Challenge Room.',
    },
    {
      step: '2',
      title: 'Answer The Questions',
      description: 'Some Rooms Are Untimed. Time Attack Gives You 30 Seconds.',
    },
    {
      step: '3',
      title: 'Check Your Place',
      description: 'See Your Score On The Leaderboard And Review What You Missed.',
    },
  ];

  const faqs = [
    {
      question: 'How Many Questions Are In The Smarter.Poker Trivia Bank?',
      answer: 'More Than 10,000, Covering Odds, Strategy, Rules, Poker History And Players.',
    },
    {
      question: 'Can I Play Multiplayer Trivia With Friends?',
      answer: 'Yes. Send A Friend A 1v1 Challenge. You Both Answer The Same Twenty Questions For The Diamond Stake You Agreed.',
    },
    {
      question: 'Is Smarter.Poker Trivia Free To Play?',
      answer: facts.answer,
    },
  ];

  return (
    <FeatureLanderLayout
      title="Multiplayer Poker Trivia & Brain Training Games"
      metaTitle="Multiplayer Poker Trivia & Brain Training Games | Smarter.Poker"
      description="Play Poker Trivia With 10,000+ Questions On Math, Strategy, History And Rules, Plus Survival, Time Attack And 1v1 Battles. Four Rooms Are Free."
      canonical="/features/poker-trivia"
      gaps={gaps}
      badgeText="10,000+ Question Poker Knowledge Bank"
      primaryCtaText="Play Poker Trivia"
      primaryCtaHref="/hub/trivia"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-trivia.md"
      markdownUrl="https://smarter.poker/features/poker-trivia.md"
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
    const { renderTriviaMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderTriviaMarkdown();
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
export default withPageVenueStats(PokerTriviaPage);
