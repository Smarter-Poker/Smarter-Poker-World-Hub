import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-training-games.mjs';
import comparison from '../../src/content/compare/tables/poker-training-games.mjs';
import facts from '../../src/content/product/facts/poker-training-games.mjs';
import {
  TRAINING_FAQS,
  TRAINING_INTRO,
  TRAINING_RELATED_LINKS,
} from '../../src/content/seo/studyFeatureCopy.mjs';
import SmarterMiniGtoDrill from '../../src/components/seo/SmarterMiniGtoDrill';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerTrainingGamesPage() {
  const { features } = facts;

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

  return (
    <div style={{ background: '#081121' }}>
      <FeatureLanderLayout
        title="Poker Training Games And GTO Drills"
        metaTitle="Poker Training Games And GTO Drills"
        description="107 Poker Training Games Across Cash, Tournaments And Spins, Graded On The Server. The First Three Levels Of Every Game Are Free."
        canonical="/features/poker-training-games"
        intro={TRAINING_INTRO}
        gaps={gaps}
        badgeText="First Three Levels Free"
        primaryCtaText="Start Training Games"
        primaryCtaHref="/hub/training"
        secondaryCtaText="View Plain Text Spec"
        secondaryCtaHref="/features/poker-training-games.md"
        markdownUrl="https://smarter.poker/features/poker-training-games.md"
        features={features}
        comparison={comparison}
        howItWorks={howItWorks}
        faqs={TRAINING_FAQS}
        relatedLinks={TRAINING_RELATED_LINKS}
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
