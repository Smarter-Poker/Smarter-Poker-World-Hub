import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getWave1Guide } from '../../src/content/seo/aiFanOutWave1Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave1Guide('best-poker-home-game-apps'), ctx);
}

export default function BestPokerHomeGameAppsPage(props) {
  return <AiFanOutGuidePage {...props} unlockGateSlot={<SmarterAccountUnlockGate surface="ai-fanout-best-poker-home-game-apps" />} />;
}
