import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-ai-coach.mjs';
import facts from '../../src/content/product/facts/poker-ai-coach.mjs';
import {
  ASSISTANT_FAQS,
  ASSISTANT_INTRO,
  ASSISTANT_RELATED_LINKS,
} from '../../src/content/seo/studyFeatureCopy.mjs';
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
      description: 'Use It To Review Hands You Have Finished. It Is Not Live Help During A Hand.',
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

  return (
    <FeatureLanderLayout
      title="Personal Poker Assistant And Leak Finder"
      metaTitle="Personal Poker Assistant Leak Finder"
      description="Review Finished Poker Hands Street By Street, Find The Mistakes That Keep Costing You, And Drill Them. Free To Open; Leak Audits Need VIP Or A Day Pass."
      canonical="/features/poker-ai-coach"
      intro={ASSISTANT_INTRO}
      gaps={gaps}
      badgeText="Free To Open"
      primaryCtaText="Open Personal Poker Assistant"
      primaryCtaHref="/hub/personal-assistant"
      secondaryCtaText="View Plain Text Spec"
      secondaryCtaHref="/features/poker-ai-coach.md"
      markdownUrl="https://smarter.poker/features/poker-ai-coach.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
        faqs={ASSISTANT_FAQS}
        jsonLd={[{ '@type': 'WebApplication', name: facts.name, description: facts.answer, url: 'https://smarter.poker/features/poker-ai-coach' }]}
        relatedLinks={ASSISTANT_RELATED_LINKS}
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
