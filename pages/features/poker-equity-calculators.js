import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/poker-equity-calculators.mjs';
import facts from '../../src/content/product/facts/poker-equity-calculators.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function PokerEquityCalculatorsPage() {
  const features = [
    {
      title: 'One Of The Only PLO5 And PLO6 Calculators On The Planet',
      description: 'Compare Five-Card And Six-Card Omaha Hands Against Up To Three Opponents, Plus Texas Holdem, Four-Card Omaha, Seven Card Stud And Razz On The Same Screen.',
    },
    {
      title: 'Tournament ICM Solver',
      description: 'Accurate Malmuth-Harville Independent Chip Model Dollar Equity Modeling For Final Table Deal Making.',
    },
    {
      title: 'Exact After The Flop',
      description: 'Every Remaining Board Is Counted Once A Flop Is Set. Before The Flop, Results Come From 10,000 Random Deals.',
    },
    {
      title: 'Outs And Pot Odds',
      description: 'Count Outs And Check The Price You Are Getting With Separate Calculators.',
    },
    {
      title: 'Webmaster Embed Widgets',
      description: 'Add A Responsive Odds Or ICM Calculator To Your Site Free, With A Credit Link To Smarter.Poker.',
    },
    {
      title: 'Free, No Account Needed',
      description: 'Run As Many Calculations As You Like. There Is No Daily Limit.',
    },
  ];

  const comparison = {
    title: 'Smarter.Poker Calculators vs. Legacy Odds Tools',
    headers: ['Feature', 'Smarter.Poker Tools', 'Equilab', 'ICMIZER 3'],
    rows: [
      ['Pricing', facts.price, 'Free But Windows Only', '$100-$300/Year Subscription'],
      ['Supported Poker Variants', '6 Games (NLH, PLO4/5/6, Stud, Razz)', 'Holdem & Basic PLO', 'MTT Push-Fold Only'],
      ['Operating Systems', 'Web, Mac, iPhone, Android, PC', 'Windows PC Desktop Only', 'Web & Desktop App'],
      ['Tournament ICM Model', 'Built-In Malmuth-Harville', 'None', 'Dedicated ICM Suite'],
      ['Webmaster Embed Support', 'Free Responsive Iframe', 'None', 'None'],
    ],
  };

  const howItWorks = [
    {
      step: '1',
      title: 'Choose Variant & Board',
      description: 'Pick Your Game Type From Holdem To PLO6 And Enter Flop, Turn, Or River Cards If Applicable.',
    },
    {
      step: '2',
      title: 'Enter The Hands',
      description: 'Enter Your Hole Cards And Up To Six Opponents, Or Up To Three In PLO5 And PLO6.',
    },
    {
      step: '3',
      title: 'Calculate Equity & ICM Value',
      description: 'Simulate Immediate Win, Tie, And Chop Probabilities Alongside Tournament Prize Pool Dollar Values.',
    },
  ];

  const faqs = [
    {
      question: 'Which Poker Games Are Supported by The Odds Calculator?',
      answer: 'Smarter.Poker Supports Texas Holdem, Pot-Limit Omaha (PLO4), 5-Card PLO (PLO5), 6-Card PLO (PLO6), Seven Card Stud, And Razz.',
    },
    {
      question: 'Does The ICM Calculator Calculate Final Table Payout Deals?',
      answer: 'Yes. The Tournament ICM Calculator Uses The Malmuth-Harville Formula To Accurately Determine Tournament Equity Across Custom Chip Stacks And Payout Structures.',
    },
    {
      question: 'Can I Embed The Calculator On My Poker Blog or Website?',
      answer: 'Yes. Smarter.Poker Provides Free Responsive Webmaster Embed Widgets At /tools/embeds And The Embed Keeps A Credit Link.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Poker Equity and ICM Calculator Suite"
      metaTitle="Poker Equity and ICM Calculator Suite | Smarter.Poker"
      description="One Of The Only PLO5 And PLO6 Calculators On The Planet. Free Multiway Poker Odds And Tournament ICM For Holdem, Omaha, Stud And Razz."
      canonical="/features/poker-equity-calculators"
      gaps={gaps}
      badgeText="PLO5 And PLO6 Included"
      primaryCtaText="Launch Odds Calculator"
      primaryCtaHref="/tools/poker-odds-calculator"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/poker-equity-calculators.md"
      markdownUrl="https://smarter.poker/features/poker-equity-calculators.md"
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
    const { renderEquityCalculatorsMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderEquityCalculatorsMarkdown();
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
export default withPageVenueStats(PokerEquityCalculatorsPage);
