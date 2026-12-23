import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/interactive-video-coaching.mjs';
import facts from '../../src/content/product/facts/interactive-video-coaching.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function InteractiveVideoCoachingPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Video Coaching Sites',
    headers: ['Feature', 'Smarter.Poker', 'PokerCoaching.com', 'Pokercode'],
    rows: [
      ['Pricing', facts.price, '$99 to $149 / Month', '$89 / Month'],
      ['Interactive Pause Quizzes', 'Your Own Marks Or Creator Chapters', 'Available On Select Videos', 'Not Available'],
      ['Integrated GTO Solver Baseline', 'Links To Solver-Graded Training', 'Requires Premium Tier', 'Theory Centric'],
      ['Integrated Bankroll & Hand Replay', 'In The Same Smarter.Poker Account', 'Separate Tools', 'Separate Community'],
      ['No Credit Card Required', 'No Card Needed', 'Credit Card For Free Trial', 'Credit Card Required'],
      ['Device Support', 'Web, iPhone, iPad, Android, PC', 'Website & Mobile App', 'Web & Mobile App'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Choose A Video',
      description: 'Browse Strategy, Tournament Coverage Or Training Series.',
    },
    {
      step: '2',
      title: 'Set A Pause Point',
      description: 'Mark The Hand You Want To Study, Or Use The Creator’s Chapters.',
    },
    {
      step: '3',
      title: 'Choose Before You Watch On',
      description: 'Pick Your Play, Read The Prompt, Then Press Play And Compare.',
    },
  ];

  const faqs = [
    {
      question: 'What Are Interactive Pause Quizzes?',
      answer: 'On Cash And Tournament Videos, The Player Can Pause At Moments You Marked Or At The Creator’s Chapters And Ask What You Would Do. Your Choice Is For Study And Is Not Graded.',
    },
    {
      question: 'Is The Smarter.Poker Video Library Free?',
      answer: facts.answer,
    },
    {
      question: 'Can I Watch Videos On Mobile?',
      answer: 'Yes. Videos And Pause Quizzes Work In Mobile Safari, Android Chrome And Desktop Browsers.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Video Library And Pause Quizzes"
      metaTitle="Poker Video Library And Pause Quizzes | Smarter.Poker"
      description="Watch Poker Strategy Videos And Tournament Coverage Free, Pause At The Hands You Choose, And Decide Your Play Before You See The Result."
      canonical="/features/interactive-video-coaching"
      gaps={gaps}
      badgeText="Free To Watch"
      primaryCtaText="Open Video Library"
      primaryCtaHref="/hub/video-library"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/interactive-video-coaching.md"
      markdownUrl="https://smarter.poker/features/interactive-video-coaching.md"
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
    const { renderVideoCoachingMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderVideoCoachingMarkdown();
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
export default withPageVenueStats(InteractiveVideoCoachingPage);
