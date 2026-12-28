import React from 'react';
import Head from 'next/head';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { getWave3Guide } from '../../src/content/seo/aiFanOutWave3Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave3Guide('how-to-run-a-poker-home-game-league'), ctx);
}

export default function HowToRunAPokerHomeGameLeaguePage(props) {
  return (
    <>
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="How To Run A Poker Home Game League RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
      </Head>
      <AiFanOutGuidePage
        {...props}
        unlockGateSlot={<SmarterAccountUnlockGate surface="ai-fanout-how-to-run-a-poker-home-game-league" />}
      />
      <div style={{ maxWidth: 1020, margin: '0 auto', padding: '0 18px 48px' }}>
        <HomeGameSeoFooterKit
          canonicalPath="/guides/how-to-run-a-poker-home-game-league"
          title="How To Run A Poker Home Game League"
          slug="guide-home-game-league"
          includeUnlockGate={false}
          includeAiPrompt={false}
          includeCitation={false}
          includeExitIntent={false}
        />
      </div>
    </>
  );
}
