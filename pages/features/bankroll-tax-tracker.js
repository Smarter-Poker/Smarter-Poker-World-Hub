import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/bankroll-tax-tracker.mjs';
import facts from '../../src/content/product/facts/bankroll-tax-tracker.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function BankrollTaxTrackerPage() {
  const features = [
    {
      title: 'Form W-2G Tax Ledger',
      description: 'Keep Your W-2G Forms In One Vault, With The Amount And Tax Withheld, So They Show In Your Yearly Report. Bankroll Pro.',
    },
    {
      title: 'Receipt Photo Capture',
      description: 'Photograph A Receipt Or Upload A File And File It Under A Trip, A Session Or The Vault. Bankroll Pro.',
    },
    {
      title: 'Hourly Win Rates & Analytics',
      description: 'See Win Rate, Hourly Results And Variance Across Your Logged Sessions. Bankroll Pro.',
    },
    {
      title: 'Exports For Your Accountant',
      description: 'Download Your Ledger As CSV, JSON Or PDF, Plus A Yearly Tax Packet PDF. These Are Records For Your Preparer, Not Tax Forms. Bankroll Pro.',
    },
    {
      title: 'Multi-Currency Support',
      description: 'Log Sessions In USD, EUR, GBP, CAD Or AUD And See Them Converted.',
    },
    {
      title: 'Free Session Logging',
      description: 'Logging Sessions, Tracking Wins And Losses, And The Profit Graph Are Free. Receipt Scanning, Tax Reports And Exports Are Included With VIP Or A 24-Hour Pass For 25 Diamonds.',
    },
  ];

  const comparison = {
    title: 'Smarter.Poker vs. Legacy Poker Bankroll Trackers',
    headers: ['Feature', 'Smarter.Poker', 'Pokerbase', 'Poker Bankroll Tracker'],
    rows: [
      ['Pricing', facts.price, '$9.99 / Month ($99.99/yr)', '$4.99 / Month'],
      ['Form W-2G Logging', 'W-2G Vault (Bankroll Pro)', 'Paid Pro Tier Only', 'Manual Notes Only'],
      ['Receipt Scanning', 'Camera Or File Upload (Bankroll Pro)', 'Paid Pro Tier Only', 'Not Available'],
      ['Export For An Accountant', 'CSV, JSON, PDF And Tax Packet (Bankroll Pro)', 'Paid Pro Tier Only', 'Basic CSV Only'],
      ['Integrated AI Coaching', 'Leak Insights (Bankroll Pro)', 'None', 'None'],
      ['Device Support', 'Web, iPhone, iPad, Android', 'iOS App Only', 'iOS & Android App'],
    ],
  };

  const howItWorks = [
    {
      title: 'Create Your Free Account',
      description: 'Sign Up In 30 Seconds On Web, iOS, Or Android With Zero Credit Card Or Deposit Required.',
    },
    {
      title: 'Log Sessions & Scan Receipts',
      description: 'Input Buy-Ins, Cashouts, Duration, Locations, And Attach Receipt Photos Or Form W-2G Documents.',
    },
    {
      title: 'Export For Your Accountant',
      description: 'Download A Yearly Report Of Sessions, Expenses And W-2Gs With Bankroll Pro.',
    },
  ];

  const faqs = [
    {
      question: 'How Does Smarter.Poker Track Form W-2G Poker Winnings?',
      answer: 'Scan Or Enter A W-2G And It Is Kept In Your Vault With The Gross Amount And Tax Withheld. Your Yearly Tax Report Lists It. Both Are Bankroll Pro Tools.',
    },
    {
      question: 'Can I Export My Records For My CPA At Tax Time?',
      answer: 'Yes, With Bankroll Pro. Download Your Ledger As CSV, JSON Or PDF, Or A Tax Packet For The Year. We Do Not Fill In Schedule C Or Any Other Tax Form.',
    },
    {
      question: 'Is Smarter.Poker Bankroll Manager Free?',
      answer: 'Session Logging, Win-Loss Tracking And The Profit Graph Are Free. Trips, Staking, Receipt Scanning, Tax Reports, Exports And Leak Analysis Are Included With VIP Or A 24-Hour Pass For 25 Diamonds.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Bankroll Manager & Form W-2G Tax Ledger"
      metaTitle="Poker Bankroll Manager & Form W-2G Tax Ledger | Smarter.Poker"
      description="Poker Bankroll Manager With Free Session Logging, Plus Form W-2G Tax Tracking, Receipt Scanning, Hourly Analytics And CSV Or PDF Exports With Bankroll Pro."
      canonical="/features/bankroll-tax-tracker"
      gaps={gaps}
      badgeText="Free Bankroll Logging, Pro Tax Tools"
      primaryCtaText="Open Bankroll Manager"
      primaryCtaHref="/hub/bankroll-manager"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/bankroll-tax-tracker.md"
      markdownUrl="https://smarter.poker/features/bankroll-tax-tracker.md"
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
    const { renderBankrollTrackerMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderBankrollTrackerMarkdown();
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
export default withPageVenueStats(BankrollTaxTrackerPage);
