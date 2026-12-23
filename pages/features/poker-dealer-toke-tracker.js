import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-dealer-toke-tracker.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerDealerTokeTrackerPage() {
  const features = [
    {
      title: 'Down-by-Down Tip Logging',
      description: 'Log Individual 30-Minute Downs With Game Stakes, Cash Tokes, Tournament Down Rates, And Table Identifiers.',
    },
    {
      title: 'Real-Time Hourly & Down Metrics',
      description: 'Automatically Compute Your Average Dollars Per Down ($/down), Hourly Toke Rate, And Cash vs Tournament Earning Ratios.',
    },
    {
      title: 'Shift Scheduling & Roster Management',
      description: 'Manage Shift Rosters Across Card Rooms, Poker Tours, And Private Clubs With Interactive Calendar Support.',
    },
    {
      title: 'Annual Tax Summary',
      description: 'Total Your Tokes For The Year And Print Or Save The Summary As A PDF For Your Tax Preparer.',
    },
    {
      title: 'Card Room Comparisons',
      description: 'Compare Earnings And Toke Averages Across Multiple Casinos, Charity Rooms, And Poker Tour Series.',
    },
    {
      title: 'Free With Diamonds Or VIP',
      description: 'The Poker Dealer Toke Tracker Is Free With Diamonds Or VIP. Every Player Gets 500 Free Diamonds When They Sign Up.',
    },
  ];

  const comparison = {
    title: 'Smarter.Poker Toke Tracker vs. DownCount',
    headers: ['Feature', 'Smarter.Poker Toke Tracker', 'DownCount'],
    rows: [
      ['Pricing', 'Free With Diamonds Or VIP', '$4.99 / Month'],
      ['Down-by-Down Logging', 'Real-Time Cash & Tournament Downs', 'Basic Down Tracking'],
      ['$/Down Analytics', 'Automated Real-Time Calculations', 'Limited Analytics'],
      ['Shift Scheduling', 'Calendar-Based Shift Management', 'In-App Only'],
      ['Annual Tax Summary', 'Print Or Save As PDF', 'Manual Calculations'],
      ['Device Support', 'Web, iOS, Android (Zero Download)', 'iOS & Android App Store'],
    ],
  };

  const howItWorks = [
    {
      title: 'Start Your Shift',
      description: 'Clock In At Your Casino Or Card Room With One Tap On Your Phone Or Tablet.',
    },
    {
      title: 'Record Each Down',
      description: 'After Every 30-Minute Rotation, Log Your Table Number, Game Type, And Tokes Earned.',
    },
    {
      title: 'View Daily & Monthly Totals',
      description: 'Review Your Running Average Dollars Per Down And Print An Annual Summary At Tax Time.',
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
      answer: 'The Poker Dealer Toke Tracker Is Free With Diamonds Or VIP. Every Player Gets 500 Free Diamonds When They Sign Up.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Dealer Toke Tracker & Shift Scheduler"
      metaTitle="Poker Dealer Toke Tracker & Shift Scheduler | Smarter.Poker"
      description="Track Poker Dealer Downs, Shifts And Tip Income. Free With Diamonds Or VIP. Every Player Gets 500 Free Diamonds When They Sign Up."
      canonical="/features/poker-dealer-toke-tracker"
      gaps={gaps}
      badgeText="Free With Diamonds Or VIP"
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
