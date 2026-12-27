import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import ProductVideo from '../../src/components/seo/ProductVideo';
import gaps from '../../src/content/seo/pageOneGaps/poker-dealer-toke-tracker.mjs';
import facts from '../../src/content/product/facts/poker-dealer-toke-tracker.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerDealerTokeTrackerPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const howItWorks = [
    {
      step: '1',
      title: 'Start Your Shift',
      description: 'Open An Event For The Room You Are Working.',
    },
    {
      step: '2',
      title: 'Record Each Down',
      description: 'Log The Table, Game And Tokes When You Rotate.',
    },
    {
      step: '3',
      title: 'Check Your Totals',
      description: 'See Your Average Per Down And Print An Annual Summary At Tax Time.',
    },
  ];

  const faqs = [
    {
      question: 'What Is A Down In Poker Dealing?',
      answer: 'A Down Is A Standard 30-Minute Shift Rotation Period That A Poker Dealer Spends Dealing At A Single Poker Table Before Rotating To The Next Table Or Taking A Break.',
    },
    {
      question: 'How Does The Toke Tracker Help With IRS Taxes?',
      answer: 'It Keeps A Dated Record Of Your Tokes And Totals Them In An Annual Summary You Can Print Or Save As A PDF. Your Monthly Tip Report To Your Employer Is Separate. The IRS Retired Form 4070 In 2024, So Use The Method Your Room Gives You.',
    },
    {
      question: 'Is Smarter.Poker Toke Tracker Free For Dealers?',
      answer: facts.answer,
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Dealer Toke Tracker & Shift Scheduler"
      metaTitle="Poker Dealer Toke Tracker & Shift Scheduler | Smarter.Poker"
      description="Track Poker Dealer Downs, Shifts And Tip Income. Free With Diamonds Or VIP. Every Player Gets 500+ Free Diamonds When They Sign Up."
      canonical="/features/poker-dealer-toke-tracker"
      gaps={gaps}
      badgeText="Free With Diamonds Or VIP"
      primaryCtaText="Open Toke Tracker"
      primaryCtaHref="/hub/toke-tracker"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-dealer-toke-tracker.md"
      markdownUrl="https://smarter.poker/features/poker-dealer-toke-tracker.md"
      video={<ProductVideo slug="poker-dealer-toke-tracker" />}
      features={features}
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
    const { renderTokeTrackerMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderTokeTrackerMarkdown();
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
export default withPageVenueStats(PokerDealerTokeTrackerPage);
