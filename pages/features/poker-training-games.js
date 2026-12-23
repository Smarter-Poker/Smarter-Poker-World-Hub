import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-training-games.mjs';
import facts from '../../src/content/product/facts/poker-training-games.mjs';
import SmarterMiniGtoDrill from '../../src/components/seo/SmarterMiniGtoDrill';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerTrainingGamesPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker vs. Legacy GTO Training Apps',
    headers: ['Feature', 'Smarter.Poker', 'DTO Poker', 'LearnWPT'],
    rows: [
      ['Pricing', facts.price, '$9.99 to $99.99 / Month', '$29 to $99 / Month'],
      ['Solver Accuracy Feedback', 'Graded Against The Solved Strategy', 'Paid Tier Only', 'Manual Video Analysis'],
      ['Browser Accessibility', '100% Browser Web & Mobile', 'Mobile App Only', 'Web Portal'],
      ['Hand History Leak Sync', 'Leak Audits In Personal Assistant', 'Separate App', 'Separate Service'],
      ['Multi-Format Scenarios', 'Cash, Tournaments, Spins, Mental Game', 'MTT Focused', 'General Theory'],
      ['Device Support', 'Web, iPhone, iPad, Android, PC', 'iOS & Android App Only', 'Desktop Browser Only'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Pick A Game',
      description: 'Choose Cash, Tournaments, Spins, Mental Game Or Advanced, Then A Level.',
    },
    {
      step: '2',
      title: 'Make Your Decision',
      description: 'Read The Hand And Choose Your Action.',
    },
    {
      step: '3',
      title: 'Read The Grade',
      description: 'See The Best Answer And Why. Solver Drills Also Show How Often Each Action Is Used.',
    },
  ];

  const faqs = [
    {
      question: 'How Do Smarter.Poker Training Games Grade My Decisions?',
      answer: 'The Server Grades Every Answer. Solver Drills Use The Solved Strategy For The Hand And Ranges Shown, Math Drills Use The Numbers In The Question, And Mental Game Questions Ask Which Response Fits.',
    },
    {
      question: 'Are Tournament And Cash Scenarios Both Included?',
      answer: 'Yes. There Are Separate Games For Cash, Tournaments And Spins, Plus Mental Game And Advanced Sets.',
    },
    {
      question: 'Is Smarter.Poker Training Free?',
      answer: facts.answer,
    },
  ];

  return (
    <div style={{ background: '#081121' }}>
      <FeatureLanderLayout
        title="GTO Poker Training Games & Interactive Decision Drills"
        metaTitle="GTO Poker Training Games & Interactive Decision Drills | Smarter.Poker"
        description="107 Poker Training Games Across Cash, Tournaments And Spins, Graded On The Server. The First Three Levels Of Every Game Are Free."
        canonical="/features/poker-training-games"
        gaps={gaps}
        badgeText="First Three Levels Free"
        primaryCtaText="Start Training Games"
        primaryCtaHref="/hub/training"
        secondaryCtaText="View Plain-Text Spec"
        secondaryCtaHref="/features/poker-training-games.md"
        markdownUrl="https://smarter.poker/features/poker-training-games.md"
        features={features}
        comparison={comparison}
        howItWorks={howItWorks}
        faqs={faqs}
      />
      <section
        aria-label="Playable GTO Poker Training Spot Preview"
        style={{
          maxWidth: 920,
          margin: '0 auto',
          padding: '0 20px 64px',
          background: '#081121',
        }}
      >
        <SmarterMiniGtoDrill
          category="Preflop"
          redirectPath="/features/poker-training-games"
        />
      </section>
    </div>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderTrainingMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderTrainingMarkdown();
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
export default withPageVenueStats(PokerTrainingGamesPage);
