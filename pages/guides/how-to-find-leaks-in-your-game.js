import React from 'react';
import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { getStudyGuide } from '../../src/content/seo/studyGuides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getStudyGuide('how-to-find-leaks-in-your-game'), ctx);
}

export default function HowToFindLeaksInYourGamePage(props) {
  return (
    <AiFanOutGuidePage
      {...props}
      unlockGateSlot={<SmarterAccountUnlockGate surface="study-how-to-find-leaks-in-your-game" />}
    />
  );
}
