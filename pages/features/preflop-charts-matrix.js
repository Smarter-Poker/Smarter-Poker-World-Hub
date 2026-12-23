import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/preflop-charts-matrix.mjs';
import facts from '../../src/content/product/facts/preflop-charts-matrix.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PreflopChartsMatrixPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker Preflop Charts vs. Paid Training Sites',
    headers: ['Feature', 'Smarter.Poker Charts', 'Upswing Poker', 'Jonathan Little PokerCoaching'],
    rows: [
      ['Pricing', facts.price, '$99/Month Subscription', '$49-$99/Month Subscription'],
      ['No App Download Needed', 'Runs In Any Browser', 'Website Login Wall', 'Website Login Wall'],
      ['Interactive 169 Matrix', 'Color-Coded Interactive Grid', 'PDF & Viewer Only', 'App & Web Viewer'],
      ['Integrated AI Leak Coach', 'Hand Replay Free; Leak Audits Paid', 'None', 'None'],
      ['Short-Stack Push-Fold', 'Push Or Fold Charts Free', 'VIP Tier Only', 'VIP Tier Only'],
      ['Cross-Platform WebRTC', 'Web, iOS, Android, PC', 'Desktop Web Only', 'Mobile App & Web'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Pick Your Seat',
      description: 'Choose A 6-Max Position To See Its Opening Range At 100 Big Blinds.',
    },
    {
      step: '2',
      title: 'Read The Grid',
      description: 'Color Shows Raise Or Fold. A Mixed Hand Shows How Often It Raises.',
    },
    {
      step: '3',
      title: 'Test Yourself',
      description: 'Open The Range Lab And Repeat The Hands You Missed.',
    },
  ];

  const faqs = [
    {
      question: 'Are Smarter.Poker Preflop Charts Based On Real GTO Solvers?',
      answer: 'The Free Opening Charts Are Teaching References Written For 6-Max Cash At 100 Big Blinds. They Are Not Solver Exports. Audited Solver Output Is On The Solutions Page In GTO Training.',
    },
    {
      question: 'Can I Use Preflop Charts On My Phone While Playing?',
      answer: 'They Open On Any Phone, But Use Them To Study Before Or After You Play. Many Card Rooms And Sites Do Not Allow Charts During A Hand.',
    },
    {
      question: 'Do I Need To Pay A Subscription?',
      answer: facts.answer,
    },
  ];

  return (
    <FeatureLanderLayout
      title="GTO Preflop Charts and Solution Matrix"
      metaTitle="GTO Preflop Charts and Solution Matrix | Smarter.Poker"
      description="Free 6-Max Preflop Opening Charts At 100 Big Blinds For All 169 Hands, Plus Push Or Fold Charts And Range Drills In Your Browser."
      canonical="/features/preflop-charts-matrix"
      gaps={gaps}
      badgeText="Free Opening Charts"
      primaryCtaText="Explore Preflop Charts"
      primaryCtaHref="/hub/preflop-charts"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/preflop-charts-matrix.md"
      markdownUrl="https://smarter.poker/features/preflop-charts-matrix.md"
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
    const { renderPreflopChartsMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPreflopChartsMarkdown();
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
export default withPageVenueStats(PreflopChartsMatrixPage);
