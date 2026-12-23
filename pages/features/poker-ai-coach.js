import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-ai-coach.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerAiCoachPage() {
  // Every claim here follows the product: src/lib/seo/hubPageSummariesData.js
  // ('personal-assistant') and the Hand History Upload page. There is no Jarvis
  // chat and no voice entry. Law: __tests__/feature-pages-claim-what-exists.law.test.mjs
  const features = [
    {
      title: 'Plain English Hand Reviews',
      description: 'Upload A Hand History And Replay It Street By Street. A Decision Gets A Grade Only When It Matches A Solved Spot. Everything Else Is Marked Replay Only.',
    },
    {
      title: 'Leak Finder',
      description: 'Groups Repeated Mistakes From Your Recorded Hands And Training By Position, Street And Action, Then Ranks Them By What They Cost.',
    },
    {
      title: 'Drills For Your Own Mistakes',
      description: 'Open A Practice Drill From A Leak And Repeat The Spot Until The Better Play Is Familiar.',
    },
    {
      title: 'Virtual Sandbox',
      description: 'Build A Scenario With Seats, Stacks, Boards And Opponent Ranges, Then Read The Equity. Sandbox Scenarios Are Not Graded.',
    },
    {
      title: 'Major Hand History Formats',
      description: 'Reads Exports From PokerStars, GGPoker, ClubGG, Americas Cardroom, Ignition, Bovada And 888poker. You Can Also Type A Live Hand In Plain English.',
    },
    {
      title: 'For Study After The Session',
      description: 'Use It To Review Hands You Have Finished. It Is Not Real-Time Help During A Hand.',
    },
  ];

  const comparison = {
    title: 'What Is Free And What Needs VIP',
    headers: ['Tool', 'Access'],
    rows: [
      ['Open Personal Assistant', 'Free'],
      ['Upload And Replay Hands', 'Free'],
      ['Virtual Sandbox', 'Free; Saving Studies Needs An Account'],
      ['Live Spot Analysis', 'VIP Or A Personal Assistant Day Pass'],
      ['Leak Audits', 'VIP Or A Personal Assistant Day Pass'],
    ],
  };

  const howItWorks = [
    {
      title: 'Add A Hand',
      description: 'Upload A Hand History File Or Type A Live Hand In Plain English.',
    },
    {
      title: 'Read The Review',
      description: 'Step Through Each Street. Solved Spots Show A Grade And What The Mistake Cost.',
    },
    {
      title: 'Practice The Leak',
      description: 'Open A Drill From The Mistakes That Keep Coming Back.',
    },
  ];

  const faqs = [
    {
      question: 'How Does Jarvis Review A Poker Hand?',
      answer: 'It Compares Each Of Your Decisions With Solved Spots On The Server. When The Hand Matches One, You See A Grade And The Cost In Big Blinds. When It Does Not, The Hand Stays Replay Only, So You Never Study A Made-Up Number.',
    },
    {
      question: 'Can It Find Leaks In My Play?',
      answer: 'Yes. Leak Finder Groups Repeated Mistakes From Your Recorded Hands And Training. Running An Audit Needs VIP Or A Personal Assistant Day Pass Paid In Diamonds.',
    },
    {
      question: 'Is The AI Poker Coach Free?',
      answer: 'Opening It, Replaying Hands And Using The Sandbox Are Free. Live Spot Analysis And Leak Audits Need VIP Or A Personal Assistant Day Pass Paid In Diamonds.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Jarvis AI Poker Coach And Leak Finder"
      metaTitle="Jarvis AI Poker Coach And Leak Finder | Smarter.Poker"
      description="Review Finished Poker Hands Street By Street, Find The Mistakes That Keep Costing You, And Drill Them. Free To Open; Leak Audits Need VIP Or A Day Pass."
      canonical="/features/poker-ai-coach"
      gaps={gaps}
      badgeText="Free To Open"
      primaryCtaText="Open Jarvis AI Coach"
      primaryCtaHref="/hub/personal-assistant"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-ai-coach.md"
      markdownUrl="https://smarter.poker/features/poker-ai-coach.md"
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
    const { renderPokerAiCoachMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPokerAiCoachMarkdown();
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
export default withPageVenueStats(PokerAiCoachPage);
