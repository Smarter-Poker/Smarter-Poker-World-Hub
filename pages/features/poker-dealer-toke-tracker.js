import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-dealer-toke-tracker.mjs';
import facts from '../../src/content/product/facts/poker-dealer-toke-tracker.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerDealerTokeTrackerPage() {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const comparison = {
    title: 'Smarter.Poker Toke Tracker vs. DownCount',
    headers: ['Feature', 'Smarter.Poker Toke Tracker', 'DownCount'],
    rows: [
      ['Pricing', facts.price, '$4.99 / Month'],
      ['Down-by-Down Logging', 'Cash And Tournament Downs', 'Basic Down Tracking'],
      ['$/Down Analytics', 'Average Per Down And Per Hour', 'Limited Analytics'],
      ['Shift Scheduling', 'Your Own Shift Calendar', 'In-App Only'],
      ['Annual Tax Summary', 'Print Or Save As PDF', 'Manual Calculations'],
      ['Device Support', 'Web, iOS, Android (Zero Download)', 'iOS & Android App Store'],
    ],
  };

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
      description="Free Toke Tracker For Poker Dealers. Log Downs And Tokes, See Your Average Per Down, Keep A Shift Calendar And Print An Annual Summary."
      canonical="/features/poker-dealer-toke-tracker"
      gaps={gaps}
      badgeText="Free For Dealers"
      primaryCtaText="Open Toke Tracker"
      primaryCtaHref="/hub/toke-tracker"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-dealer-toke-tracker.md"
      markdownUrl="https://smarter.poker/features/poker-dealer-toke-tracker.md"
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
