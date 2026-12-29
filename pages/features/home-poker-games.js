import React from 'react';
import Head from 'next/head';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import ProductVideo from '../../src/components/seo/ProductVideo';
import gaps from '../../src/content/seo/pageOneGaps/home-poker-games.mjs';
import facts from '../../src/content/product/facts/home-poker-games.mjs';
import {
  HOME_GAMES_FAQS,
  HOME_GAMES_INTRO,
  HOME_GAMES_RELATED,
} from '../../src/content/seo/discoveryFeatureCopy.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

function HomePokerGamesPage() {
  const { features } = facts;
  const faqs = HOME_GAMES_FAQS.map((faq) => (
    faq.question === 'Is There Any Fee To List Or Join A Home Game?'
      ? { ...faq, answer: facts.answer }
      : faq
  ));

  const howItWorks = [
    {
      step: '1',
      title: 'Find A Game',
      description: 'Search By City Or State And Open A Listing.',
    },
    {
      step: '2',
      title: 'Read The Details',
      description: 'Check The Stakes, Format, Schedule And House Rules.',
    },
    {
      step: '3',
      title: 'Ask For A Seat',
      description: 'Send A Request Or Join The Waitlist, And Get A Notification When The Host Answers.',
    },
  ];

  return (
    <>
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Smarter.Poker Home Poker Games Features RSS Feed"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Smarter.Poker Home Poker Games Features JSON Feed Feed"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
      </Head>
      <FeatureLanderLayout
        title="Home Poker Game Directory And Host Tools"
        metaTitle="Home Poker Game Directory And Host Tools | Smarter.Poker"
        description="Find Home Poker Games By City And State, See Stakes And House Rules, Ask For A Seat, And Host Your Own Game Free With A Waitlist And Clock."
        intro={HOME_GAMES_INTRO}
        canonical="/features/home-poker-games"
        gaps={gaps}
        badgeText="Free For Hosts And Players"
        primaryCtaText="Host A Game"
        primaryCtaHref="/hub/home-games/host-guide"
        secondaryCtaText="View Plain Text Spec"
        secondaryCtaHref="/features/home-poker-games.md"
        markdownUrl="https://smarter.poker/features/home-poker-games.md"
        video={<ProductVideo slug="home-poker-games" />}
        features={features}
        howItWorks={howItWorks}
        faqs={faqs}
        relatedLinks={HOME_GAMES_RELATED}
      />
      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '0 20px 64px' }}>
        <HomeGameSeoFooterKit
          canonicalPath="/features/home-poker-games"
          title="Home Poker Game Directory And Host Tools"
          slug="features-home-poker-games"
          includeUnlockGate={false}
          includeAiPrompt={false}
          includeCitation={false}
        />
      </div>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderHomeGamesMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderHomeGamesMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: { venueStats: await getVenueStatsProps() },
  };
}

export default withPageVenueStats(HomePokerGamesPage);
