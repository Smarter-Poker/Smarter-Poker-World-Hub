import React from 'react';
import Head from 'next/head';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import GrowthContextualSeoBridge from '../../src/components/growth/GrowthContextualSeoBridge';
import CompareGrowthBridgeSection from '../../src/components/compare/CompareGrowthBridgeSection';
import { getWave1Guide } from '../../src/content/seo/aiFanOutWave1Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave1Guide('best-poker-home-game-apps'), ctx);
}

export default function BestPokerHomeGameAppsPage(props) {
  return (
    <>
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Best Poker Home Game Apps Comparison RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
      </Head>
      <AiFanOutGuidePage
        {...props}
        unlockGateSlot={
          <>
            <CompareGrowthBridgeSection
              vertical="home_games"
              slug="best-poker-home-game-apps"
              title="Best Poker Home Game Apps Kit"
              utmMedium="compare_bridge"
              bridgeComponent={GrowthContextualSeoBridge}
            />
            <SmarterAccountUnlockGate surface="ai-fanout-best-poker-home-game-apps" />
          </>
        }
      />
      <div style={{ maxWidth: 1020, margin: '0 auto', padding: '0 18px 48px' }}>
        <HomeGameSeoFooterKit
          canonicalPath="/compare/best-poker-home-game-apps"
          title="Best Poker Home Game Apps (2027)"
          slug="compare-best-home-game-apps"
          includeUnlockGate={false}
          includeAiPrompt={false}
          includeCitation={false}
          includeExitIntent={false}
        />
      </div>
    </>
  );
}
