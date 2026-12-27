import React from 'react';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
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
  ];

  return (
    <FeatureLanderLayout
      title="Club Commander Waitlists And Clocks"
      metaTitle="Club Commander Waitlists And Clocks | Smarter.Poker"
      description="Poker Room Software With Live Waitlists, Tournament Clocks, TV Displays And Player Text Alerts. Free For Players; Rooms Pay A Monthly Plan After A $1 First Month."
      intro={CLUB_COMMANDER_INTRO}
      canonical="/features/club-commander"
      gaps={gaps}
      badgeText="First Month $1"
      primaryCtaText="Launch Club Commander"
      primaryCtaHref="/hub/commander"
      secondaryCtaText="View Plain Text Spec"
      secondaryCtaHref="/features/club-commander.md"
      markdownUrl="https://smarter.poker/features/club-commander.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={CLUB_COMMANDER_FAQS}
      relatedLinks={CLUB_COMMANDER_RELATED}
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
