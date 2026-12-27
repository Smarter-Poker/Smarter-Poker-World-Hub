import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getDiscoveryGuide } from '../../src/content/seo/discoveryGuides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getDiscoveryGuide('how-to-run-a-private-poker-club'), ctx);
}

export default function HowToRunAPrivatePokerClubPage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={<SmarterAccountUnlockGate surface="discovery-how-to-run-a-private-poker-club" />}
    />
  );
}
