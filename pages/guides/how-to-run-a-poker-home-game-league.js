import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getWave3Guide } from '../../src/content/seo/aiFanOutWave3Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave3Guide('how-to-run-a-poker-home-game-league'), ctx);
}

export default function HowToRunAPokerHomeGameLeaguePage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={<SmarterAccountUnlockGate surface="ai-fanout-how-to-run-a-poker-home-game-league" />}
    />
  );
}
