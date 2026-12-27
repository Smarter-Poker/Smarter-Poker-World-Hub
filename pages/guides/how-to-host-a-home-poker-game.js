import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getDiscoveryGuide } from '../../src/content/seo/discoveryGuides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getDiscoveryGuide('how-to-host-a-home-poker-game'), ctx);
}

export default function HowToHostAHomePokerGamePage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={<SmarterAccountUnlockGate surface="discovery-how-to-host-a-home-poker-game" />}
    />
  );
}
