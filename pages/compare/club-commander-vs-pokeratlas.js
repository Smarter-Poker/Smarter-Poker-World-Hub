import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import CompareGrowthBridgeSection from '../../src/components/compare/CompareGrowthBridgeSection';

const MARKDOWN_SPEC = `# Smarter.Poker Club Commander Vs. Legacy Poker Room Waitlist Software

Smarter.Poker pairs public Poker Near Me player discovery and Reverse-Demand room alerts with Club Commander cloud floor, waitlist, and tournament management on standard iPads and Smart TVs.

## Platform Comparison

| Capability | Smarter.Poker + Club Commander | Legacy Room Systems (PokerAtlas / Bravo) |
| :--- | :--- | :--- |
| Hardware Requirement | Any Standard iPad, Laptop, And Smart TV Browser | Proprietary Podium Terminals And Hardware Contracts |
| Local Player Demand Signals | Built-In Reverse-Demand Alerts From Local Searches | Passive Listing Page Only |
| Room Directory Claim | Claim Listed Poker Room Profile Online | Manual Sales Onboarding Cycle |
| Waitlist & Seat Alerts | Two-Way SMS Seat Alerts Plus QR Table Check-Ins | Podium Callouts Or App-Only Push |
| Floor Table Tents | Instant Printable QR Table-Tent Generator | Custom Print Vendor Required |

## Check Local Player Demand For Your Poker Room

Search your poker room and view live local player demand signals:
https://smarter.poker/start/poker-club
`;

export default function ClubCommanderVsPokerAtlasPage() {
  const features = [
    {
      title: 'Reverse-Demand Local Player Discovery',
      description: 'See Real Local Player Waitlist And Tournament Alert Requests In Your City Before You Even Finish Claiming Your Room Profile.',
    },
    {
      title: 'Runs On Standard iPads And Smart TVs',
      description: 'Operate Podium Waitlists, Floor Table Rotations, And Overhead Tournament Clocks Directly In Modern Web Browsers Without Proprietary Hardware.',
    },
    {
      title: 'Fast Listed Room Claim Workflow',
      description: 'Search Our Listed Poker Room Directory, Verify Manager Control Online, And Keep Cash Stakes And Tournament Schedules Current.',
    },
    {
      title: 'Two-Way SMS Player Call-Backs',
      description: 'Text Players Automatically When Their 1/2 NLH Or 2/5 PLO Seat Opens So Your Floor Fills Empty Chairs Faster.',
    },
    {
      title: 'Printable Floor QR Table-Tents',
      description: 'Place Scannable QR Cards At The Podium And Tables So Walk-In Players Join Waitlists And Tournament Schedules In One Tap.',
    },
    {
      title: '24/7 Live Setup Concierge',
      description: 'Get Instant Answers On Podium iPad Setup, TV Display Ratios, And Tournament Clock Configuration Whenever Your Floor Team Is Working.',
    },
  ];

  const comparison = {
    title: 'Club Commander Vs. Legacy Poker Room Waitlist Systems',
    headers: ['Capability', 'Smarter.Poker + Club Commander', 'Legacy Hardware Vendors'],
    rows: [
      ['Podium & TV Hardware', 'Standard iPads, Laptops & Smart TVs', 'Proprietary Kiosk & Server Contracts'],
      ['Local Player Acquisition', 'Poker Near Me Reverse-Demand Signals', 'Directory Listing Only'],
      ['Directory Profile Claim', 'Self-Serve Manager Claim At /start/poker-club', 'Manual Account Rep Process'],
      ['Player Seat Alerts', 'Two-Way SMS & Mobile Browser QR', 'App Download Required'],
      ['Physical Table Signage', 'Built-In Printable QR Table-Tents', 'Not Included'],
    ],
  };

  const howItWorks = [
    {
      title: 'Search Your Poker Club Or City',
      description: 'Open /start/poker-club To Check Your Listed Room Status And View Local Player Demand Signals In Your Market.',
    },
    {
      title: 'Claim Manager Control',
      description: 'Submit Your Floor Manager Contact Details In Two Quick Steps To Unlock Your Room QR Code And Printable Signage.',
    },
    {
      title: 'Test-Drive Club Commander On iPad',
      description: 'Launch The Interactive Floor Waitlist And Tournament Clock Demo On Any Podium Tablet Or Office Display.',
    },
  ];

  const faqs = [
    {
      question: 'Do We Need Proprietary Kiosks Or Dedicated Servers For Club Commander?',
      answer: 'No. Club Commander Runs In Any Modern Browser On Standard iPads At The Podium And Smart TVs Or HDMI Displays Across Your Poker Room.',
    },
    {
      question: 'How Does Reverse-Demand Player Discovery Help Unclaimed Poker Rooms?',
      answer: 'When Local Players Request Waitlist Or Tournament Alerts In Your Area On Smarter.Poker, Those Demand Signals Accumulate On Your Listed Room Profile Ready For You To Claim.',
    },
    {
      question: 'Can We Claim Our Existing Listed Poker Room Profile First?',
      answer: 'Yes. Claiming And Updating Your Public Listed Poker Room Profile On Smarter.Poker Starts Immediately At /start/poker-club.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Club Commander Vs. Legacy Poker Room Waitlist Software"
      metaTitle="Club Commander Vs. PokerAtlas Rooms"
      description="Compare Smarter.Poker Club Commander Against Legacy PokerAtlas And Bravo Hardware Systems For iPad Waitlists, TV Clocks, And Local Player Discovery."
      canonical="/compare/club-commander-vs-pokeratlas"
      badgeText="Poker Room Floor Software Comparison"
      primaryCtaText="Check Local Room Demand"
      primaryCtaHref="/start/poker-club?utm_source=world_hub_internal&utm_medium=compare_bridge"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/compare/club-commander-vs-pokeratlas?format=md"
      markdownUrl="https://smarter.poker/compare/club-commander-vs-pokeratlas?format=md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={faqs}
      afterHeader={<CommanderDemoCallout />}
      afterContent={
        <CompareGrowthBridgeSection
          vertical="poker_clubs"
          slug="club-commander-vs-pokeratlas"
          title="Club Commander Poker Room Suite"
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
    res.setHeader('Link', '<https://smarter.poker/compare/club-commander-vs-pokeratlas>; rel="canonical"');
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
