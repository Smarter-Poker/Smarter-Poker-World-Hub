import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getStudyGuide } from '../../src/content/seo/studyGuides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getStudyGuide('best-poker-training-games'), ctx);
}

export default function BestPokerTrainingGamesPage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={<SmarterAccountUnlockGate surface="study-best-poker-training-games" />}
    />
  );
}
