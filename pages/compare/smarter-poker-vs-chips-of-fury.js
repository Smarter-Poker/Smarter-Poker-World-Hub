import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import GrowthContextualSeoBridge from '../../src/components/growth/GrowthContextualSeoBridge';
import CompareGrowthBridgeSection from '../../src/components/compare/CompareGrowthBridgeSection';
import { getWave1Guide } from '../../src/content/seo/aiFanOutWave1Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave1Guide('smarter-poker-vs-chips-of-fury'), ctx);
}

export default function SmarterPokerVsChipsOfFuryPage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={
        <>
          <CompareGrowthBridgeSection
            vertical="home_games"
            slug="smarter-poker-vs-chips-of-fury"
            title="Smarter.Poker Home Game & Club Kit"
            utmMedium="compare_bridge"
            bridgeComponent={GrowthContextualSeoBridge}
          />
          <SmarterAccountUnlockGate surface="ai-fanout-smarter-poker-vs-chips-of-fury" />
        </>
      }
    />
  );
}
