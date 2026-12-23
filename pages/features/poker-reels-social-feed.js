import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-reels-social-feed.mjs';
import facts from '../../src/content/product/facts/poker-reels-social-feed.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerReelsSocialFeedPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker Reels vs. Generic Social Media',
    headers: ['Feature', 'Smarter.Poker Reels', 'Instagram Reels', 'TikTok'],
    rows: [
      ['Community Focus', 'Poker First, With Some Casino And Sports Clips', 'General Entertainment', 'General Entertainment'],
      ['Hand History Tagging', 'Discuss Hands In The Comments', 'None', 'None'],
      ['Integrated AI Coach', 'Hand Replay Free; Leak Audits Paid', 'None', 'None'],
      ['Diamond Player Rewards', 'Diamonds For Posting, Up To A Daily Limit', 'Complex Monetization', 'Ad Share Thresholds'],
      ['In-Browser Play', 'Runs In Any Browser', 'App Store Download Push', 'App Store Download Push'],
      ['Poker Tournament Sync', 'Links To Rooms And Schedules', 'None', 'None'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Pick A Clip',
      description: 'Choose A Poker Video From Your Phone Or Computer.',
    },
    {
      step: '2',
      title: 'Add A Caption',
      description: 'Say What Happened. Stacks And Positions Help Other Players Answer.',
    },
    {
      step: '3',
      title: 'Join The Discussion',
      description: 'Read The Comments And Follow Players You Like.',
    },
  ];

  const faqs = [
    {
      question: 'What Kind Of Content Can I Share On Smarter.Poker Reels?',
      answer: 'Poker Hands, Bad Beats, Wins, Strategy And Home Game Moments That You Have The Right To Post.',
    },
    {
      question: 'Do I Need A Mobile App To Watch Or Post Poker Reels?',
      answer: 'No. Reels Runs In Safari, Chrome And Other Modern Browsers.',
    },
    {
      question: 'Is It Free To Post On Smarter.Poker?',
      answer: facts.answer,
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Reels and Social Video Feeds"
      metaTitle="Poker Reels and Social Video Feeds | Smarter.Poker"
      description="Watch Short Poker Clips And Post Your Own Hands On A Social Feed For Poker Players. Free To Watch, And Free To Post With An Account."
      canonical="/features/poker-reels-social-feed"
      gaps={gaps}
      badgeText="Free To Watch And Post"
      primaryCtaText="Watch Poker Reels"
      primaryCtaHref="/hub/reels"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-reels-social-feed.md"
      markdownUrl="https://smarter.poker/features/poker-reels-social-feed.md"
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
    const { renderSocialReelsMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderSocialReelsMarkdown();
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
export default withPageVenueStats(PokerReelsSocialFeedPage);
