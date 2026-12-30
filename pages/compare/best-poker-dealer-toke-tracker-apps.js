import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import GrowthContextualSeoBridge from '../../src/components/growth/GrowthContextualSeoBridge';
import CompareGrowthBridgeSection from '../../src/components/compare/CompareGrowthBridgeSection';
import { getWave2Guide } from '../../src/content/seo/aiFanOutWave2Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave2Guide('best-poker-dealer-toke-tracker-apps'), ctx);
}

export default function BestPokerDealerTokeTrackerAppsPage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={
        <>
          <CompareGrowthBridgeSection
            vertical="creators"
            slug="best-poker-dealer-toke-tracker-apps"
            title="Poker Dealer Toke Tracker & Ambassador Kit"
            utmMedium="compare_bridge"
            bridgeComponent={GrowthContextualSeoBridge}
          />
          <SmarterAccountUnlockGate surface="ai-fanout-best-poker-dealer-toke-tracker-apps" />
        </>
      }
    />
  );
}
