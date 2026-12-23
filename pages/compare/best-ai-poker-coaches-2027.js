import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getWave2Guide } from '../../src/content/seo/aiFanOutWave2Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave2Guide('best-ai-poker-coaches-2027'), ctx);
}

export default function BestAiPokerCoaches2027Page(props) {
  return <AiFanOutGuidePage {...props} unlockGateSlot={<SmarterAccountUnlockGate surface="ai-fanout-best-ai-poker-coaches-2027" />} />;
}
