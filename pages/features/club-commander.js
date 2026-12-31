import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import gaps from '../../src/content/seo/pageOneGaps/club-commander.mjs';
import comparison from '../../src/content/compare/tables/club-commander.mjs';
import facts from '../../src/content/product/facts/club-commander.mjs';
import {
  CLUB_COMMANDER_FAQS,
  CLUB_COMMANDER_INTRO,
  CLUB_COMMANDER_RELATED,
} from '../../src/content/seo/discoveryFeatureCopy.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function ClubCommanderFeaturePage() {
  const { features } = facts;

  const howItWorks = [
    {
      step: '1',
      title: 'Create Your Room',
      description: 'Choose A Plan, Then Add Your Games, Stakes And Tables.',
    },
    {
      step: '2',
      title: 'Open The List',
      description: 'Let Players Add Themselves From Their Phones. Charity And Club Plans Can Also Open A TV Display In Any Smart TV Browser.',
    },
    {
      step: '3',
      title: 'Seat Players And Run Tournaments',
      description: 'Text Players When A Seat Opens And Run The Clock From A Tablet.',
    },
    {
      step: '4',
      title: 'Switch Over And Run Enterprise Floor Operations',
      description:
        'Use The 10-Minute Bravo / PokerAtlas / Tournament Director TDT Switchover Importer, 5-Locale (EN/ES/VI/ZH/KO) Walk-Up Kiosk With Apple/Google Wallet Live Push & 250m Geofence Passes, 4-Hour LAN Offline Relay & IndexedDB Cryptographic Queue, Signed 1920x1080 RFID OBS Stream Overlay With 15-Minute Security Embargo, And FinCEN CTR XML, IRS IRIS XML (W-2G & 1099-MISC), Form 8027 & IRS FIRE Pub. 1220 E-Filing With Confidential 30-Day SAR Vault & OFAC Gate.',
    },
  ];

  const enterpriseHighlights = (
    <section
      aria-label="Enterprise Cardroom Capabilities"
      style={{
        maxWidth: 1080,
        margin: '0 auto 32px',
        padding: '22px 20px',
        background: '#0B1426',
        border: '1px solid #1054AE',
        color: '#F2F7FF',
      }}
    >
      <h2 style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#F2F7FF' }}>
        Enterprise Cardroom Compliance, Broadcast And Continuity
      </h2>
      <ul style={{ margin: 0, paddingLeft: 20, color: '#DCE8F5', lineHeight: 1.65, fontSize: 14 }}>
        <li>FinCEN CTR XML, IRS IRIS XML (W-2G &amp; $600+ 1099-MISC), Form 8027 &amp; IRS FIRE Pub. 1220 E-Filing + Confidential 30-Day SAR Vault &amp; OFAC Gate</li>
        <li>4-Hour LAN Offline Relay &amp; IndexedDB Cryptographic Queue</li>
        <li>Signed 1920x1080 RFID OBS Stream Overlay &amp; 15-Minute Security Embargo</li>
        <li>5-Locale (EN/ES/VI/ZH/KO) Walk-Up Kiosk + Apple/Google Wallet Live Push &amp; 250m Geofence Passes</li>
        <li>10-Minute Bravo / PokerAtlas / Tournament Director TDT Switchover Importer</li>
      </ul>
    </section>
  );

  return (
    <FeatureLanderLayout
      title="Club Commander Waitlists And Clocks"
      metaTitle="Club Commander Waitlists And Clocks | Smarter.Poker"
      description="Poker Room Software With Live Waitlists, Tournament Clocks, TV Displays And Player Text Alerts. Free For Players; Rooms Pay A Monthly Plan After A $1 First Month."
      intro={CLUB_COMMANDER_INTRO}
      canonical="/features/club-commander"
      gaps={gaps}
      badgeText="First Month $1"
      primaryCtaText="Add Your Club"
      primaryCtaHref="/hub/commander"
      secondaryCtaText="View Plain Text Spec"
      secondaryCtaHref="/features/club-commander.md"
      markdownUrl="https://smarter.poker/features/club-commander.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={CLUB_COMMANDER_FAQS}
      relatedLinks={CLUB_COMMANDER_RELATED}
      afterHeader={<CommanderDemoCallout />}
      afterContent={enterpriseHighlights}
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
    const { renderClubCommanderMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderClubCommanderMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }
  setPublicSeoHtmlCache(res);
  return { props: { venueStats: await getVenueStatsProps() } };
}

export default withPageVenueStats(ClubCommanderFeaturePage);
