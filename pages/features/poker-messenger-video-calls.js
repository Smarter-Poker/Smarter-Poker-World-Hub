import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-messenger-video-calls.mjs';
import facts from '../../src/content/product/facts/poker-messenger-video-calls.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerMessengerVideoCallsPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Video Poker Apps',
    headers: ['Feature', 'Smarter.Poker', 'Pokerface', 'PokerUp'],
    rows: [
      ['Pricing', facts.price, 'Heavy Microtransactions', 'Coin Energy System'],
      ['No App Download Needed', 'Runs In Any Browser', 'Native App Required', 'Native App Required'],
      ['Live Table Video Calls', 'One-On-One Video Calls', 'Mobile Screen Only', 'Mobile Screen Only'],
      ['Hand History Sharing', 'Share Links In Any Chat', 'Basic Text Only', 'Basic Text Only'],
      ['Integrated AI Coach', 'Hand Replay Free; Leak Audits Paid', 'None', 'None'],
      ['Platform Availability', 'Web, iPhone, iPad, Android, PC', 'iOS & Android App Only', 'iOS & Android App Only'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Create Your Free Account',
      description: 'Sign In On A Phone Or Computer.',
    },
    {
      step: '2',
      title: 'Open A Conversation',
      description: 'Message A Friend Or Start A Group Chat.',
    },
    {
      step: '3',
      title: 'Call A Friend',
      description: 'Start A Voice Or Video Call From A Direct Conversation.',
    },
  ];

  const faqs = [
    {
      question: 'Can I Use Video Calls In My Home Game On Smarter.Poker?',
      answer: 'Two Friends Can Talk On A Video Call. Calls Are One-On-One, So A Group Needs Another App For Video.',
    },
    {
      question: 'Does Smarter.Poker Messenger Require A Separate App Download?',
      answer: 'No. Messages, Voice And Video Calls Run In Safari, Chrome And Other Modern Browsers.',
    },
    {
      question: 'Is Smarter.Poker Messenger Free To Use?',
      answer: facts.answer,
    },
  ];

  return (
    <FeatureLanderLayout
      title="Live Poker Messenger & Video Calls"
      metaTitle="Live Poker Messenger & Video Calls | Smarter.Poker"
      description="Message Poker Friends And Groups, And Start One-On-One Voice Or Video Calls In Your Browser. Free With An Account, With No App To Download."
      canonical="/features/poker-messenger-video-calls"
      gaps={gaps}
      badgeText="Free With An Account"
      primaryCtaText="Open Poker Messenger"
      primaryCtaHref="/hub/messenger"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-messenger-video-calls.md"
      markdownUrl="https://smarter.poker/features/poker-messenger-video-calls.md"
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
    const { renderMessengerMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderMessengerMarkdown();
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
export default withPageVenueStats(PokerMessengerVideoCallsPage);
