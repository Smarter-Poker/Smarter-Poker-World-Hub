import AiFanOutGuidePage, { buildAiFanOutGuideSsr } from '../../src/components/seo/AiFanOutGuidePage';
import { getWave1Guide } from '../../src/content/seo/aiFanOutWave1Guides.mjs';

export async function getServerSideProps(ctx) {
  return buildAiFanOutGuideSsr(getWave1Guide('best-poker-room-management-software'), ctx);
}

export default AiFanOutGuidePage;
