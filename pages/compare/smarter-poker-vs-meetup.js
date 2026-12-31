import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import CompareGrowthBridgeSection from '../../src/components/compare/CompareGrowthBridgeSection';

const MARKDOWN_SPEC = `# Smarter.Poker Vs. Meetup For Poker Home Games And Local Leagues

Smarter.Poker provides a purpose-built poker home game and local league management suite at no cost to hosts or players, replacing generic paid calendar subscriptions on Meetup.

## Feature Comparison

| Capability | Smarter.Poker | Meetup |
| :--- | :--- | :--- |
| Host Organizer Pricing | $1 A Month For 3 Months, Then $29; Players Free | Recurring Monthly Organizer Fees |
| TV Tournament Blind Clock | Built-In Full-Screen Clock With Live QR | Not Included |
| Starting Chip Breakdown Calculator | Built-In Denomination And Stack Planner | Not Included |
| Automated Two-Way SMS Seat Waitlist | Real-Time Seat Opening Alerts | Email Reminders Only |
| Printable Physical QR Table-Tents | 1-Click Folded Table-Tent Generator | Not Included |
| Online Backup Tables When Short-Handed | Private Online Tables (18+ Play Credits) | Not Included |

## Launch Your Free Home Game Clock

Open the interactive chip calculator and full-screen TV blind clock directly:
https://smarter.poker/start/home-game
`;

export default function SmarterPokerVsMeetupPage() {
  const features = [
    {
      title: 'Zero Monthly Organizer Fees',
      description: 'Host Private Home Poker Games And Friendly Neighborhood Leagues Without Paying Recurring Monthly Group Subscription Fees.',
    },
    {
      title: 'Full-Screen TV Tournament Blind Clock',
      description: 'Project Live Countdown Timers, Next Blind Levels, Ante Schedules, And Embedded Table Check-In QR Codes On Any Living Room TV.',
    },
    {
      title: 'Instant Chip Denomination Calculator',
      description: 'Enter Player Count, Buy-In Size, And Target Duration To Calculate Starting Stack Chip Breakdowns And Timed Blind Progressions.',
    },
    {
      title: 'Two-Way SMS Seat Waitlists',
      description: 'Fill Last-Minute Cancellations Automatically With Instant SMS Seat Alerts When An Open Chair Becomes Available.',
    },
    {
      title: 'Printable Physical QR Table-Tents',
      description: 'Generate Folded Table-Tent Cards In One Click So Every Guest At The Felt Scans Into Live Blinds And Future Game Invites.',
    },
    {
      title: 'Online Backup Tables For Rainouts',
      description: 'Keep Your Regular Crew Connected Between Live Nights When Short-Handed Using Private Online Tables For Adults 18+.',
    },
  ];

  const comparison = {
    title: 'Smarter.Poker Vs. Meetup Organizer Subscriptions',
    headers: ['Capability', 'Smarter.Poker', 'Meetup'],
    rows: [
      ['Host Monthly Cost', '$1 A Month For 3 Months, Then $29', 'Paid Monthly Organizer Plans'],
      ['Tournament Blind Clock', 'Built-In Full-Screen TV Clock', 'None'],
      ['Chip Stack Calculator', 'Built-In Denomination Planner', 'None'],
      ['Seat Waitlist Alerts', 'Two-Way SMS Seat Notifications', 'Generic Calendar RSVPs'],
      ['Physical Table QR Cards', '1-Click Printable Table-Tents', 'None'],
      ['Poker Directory Discovery', 'Local City And Zip Discovery', 'General Hobby Search'],
    ],
  };

  const howItWorks = [
    {
      title: 'Configure Players And Target Duration',
      description: 'Set Your Table Size, Starting Chip Denomination, And Target Hours On The Interactive Home Game Planner.',
    },
    {
      title: 'Unlock Your TV Clock And QR Table-Tent',
      description: 'Save Your Preset With Email Or Mobile To Launch Full-Screen Clock Mode And Print Your Table Check-In Card.',
    },
    {
      title: 'Invite Your Regular Poker Group',
      description: 'Share Your Direct Table Code So Players Check In At The Felt And Receive SMS Alerts Before Next Game Night.',
    },
  ];

  const faqs = [
    {
      question: 'Does Smarter.Poker Charge Hosts Monthly Group Fees Like Meetup?',
      answer: 'No. Home Game Hosting, Chip Breakdown Calculators, Full-Screen TV Blind Clocks, And Printable QR Table-Tents Carry No Monthly Organizer Subscription Fee.',
    },
    {
      question: 'Can Players Scan Into My Home Game Without Downloading An App?',
      answer: 'Yes. Every TV Clock And Printable Table-Tent Displays A Scannable QR Code That Opens Fast In Any Mobile Browser.',
    },
    {
      question: 'How Fast Can I Move My Existing Poker Group Over?',
      answer: 'Setup Takes Under 60 Seconds At /start/home-game. Paste Or Text Your Table Invite Link To Your Regular Players Immediately.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Smarter.Poker Vs. Meetup For Poker Home Games"
      metaTitle="Smarter.Poker Vs. Meetup Home Games"
      description="Compare Smarter.Poker Against Paid Meetup Subscriptions For Running Home Poker Games, TV Blind Clocks, Chip Calculators, And SMS Seat Waitlists."
      canonical="/compare/smarter-poker-vs-meetup"
      badgeText="Home Game Host Comparison"
      primaryCtaText="Launch Free Home Game Clock"
      primaryCtaHref="/start/bar-league?utm_source=world_hub_internal&utm_medium=compare_bridge"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/compare/smarter-poker-vs-meetup?format=md"
      markdownUrl="https://smarter.poker/compare/smarter-poker-vs-meetup?format=md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={faqs}
      afterContent={
        <CompareGrowthBridgeSection
          vertical="bar_leagues"
          slug="smarter-poker-vs-meetup"
          title="Smarter.Poker Bar & Home League Suite"
          utmMedium="compare_bridge"
        />
      }
    />
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    String(req?.url || '').includes('format=md');

  if (isMarkdownRequested) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', '<https://smarter.poker/compare/smarter-poker-vs-meetup>; rel="canonical"');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(MARKDOWN_SPEC);
    res.end();
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
  }
  return { props: {} };
}
