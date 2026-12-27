import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/bankroll-tax-tracker.mjs';
import comparison from '../../src/content/compare/tables/bankroll-tax-tracker.mjs';
import facts from '../../src/content/product/facts/bankroll-tax-tracker.mjs';
import {
  BANKROLL_FAQS,
  BANKROLL_INTRO,
  BANKROLL_RELATED_LINKS,
} from '../../src/content/seo/studyFeatureCopy.mjs';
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
      title: 'Hourly Win Rates And Analytics',
      description: 'See Win Rate, Hourly Results And Variance Across Your Logged Sessions. Bankroll Pro.',
    },
    {
      title: 'Exports For Your Accountant',
      description: 'Download Your Ledger As CSV, JSON Or PDF, Plus A Yearly Tax Packet PDF. These Are Records For Your Preparer, Not Tax Forms. Bankroll Pro.',
    },
    {
      title: 'Multi Currency Support',
      description: 'Log Sessions In USD, EUR, GBP, CAD Or AUD And See Them Converted.',
    },
    {
      title: 'Free Session Logging',
      description: `${facts.answer} Receipt Scanning, Tax Reports And Exports Are Included With VIP Or A 24 Hour Pass For 25 Diamonds.`,
    },
  ];

  const howItWorks = [
    {
      title: 'Create Your Free Account',
      description: 'Sign Up On Web, iOS Or Android. No Buy-In Necessary.',
    },
    {
      title: 'Log Sessions And Scan Receipts',
      description: 'Enter Buy Ins, Cash Outs, Duration, Locations, And Attach Receipt Photos Or Form W-2G Documents.',
    },
    {
      title: 'Export For Your Accountant',
      description: 'Download A Yearly Report Of Sessions, Expenses And W-2Gs With Bankroll Pro.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Bankroll Manager And Tax Ledger"
      metaTitle="Poker Bankroll Manager And Tax Ledger"
      description="Poker Bankroll Manager With Free Session Logging, Plus Form W-2G Tax Tracking, Receipt Scanning, Hourly Analytics And CSV Or PDF Exports With Bankroll Pro."
      canonical="/features/bankroll-tax-tracker"
      intro={BANKROLL_INTRO}
      gaps={gaps}
      badgeText="Free Bankroll Logging, Pro Tax Tools"
      primaryCtaText="Open Bankroll Manager"
      primaryCtaHref="/hub/bankroll-manager"
      secondaryCtaText="View Plain Text Spec"
      secondaryCtaHref="/features/bankroll-tax-tracker.md"
      markdownUrl="https://smarter.poker/features/bankroll-tax-tracker.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={BANKROLL_FAQS}
      relatedLinks={BANKROLL_RELATED_LINKS}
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
