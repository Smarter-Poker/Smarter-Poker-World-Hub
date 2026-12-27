/**
 * Canonical registry of retired or creator-removed YouTube video IDs previously
 * crawled by Google Search Console under /hub/video-library/watch/<id>/<slug>.
 *
 * Permanently 308-redirects both /hub/video-library/watch/<id> and
 * /hub/video-library/watch/<id>/:slug* to their evergreen destination (default
 * /hub/video-library) so retired external YouTube videos never produce 404 or
 * 4xx crawl errors in Google Search Console, and can never re-enter
 * /sitemap-videos.xml.
 */

const RETIRED_VIDEO_WATCH_CUSTOM_DESTINATIONS = Object.freeze({
  gy5wNpDc_f4: '/learn/best-poker-players-of-all-time',
  IGYA_OwBpYY: '/poker-rooms/first-time-guide',
});

const RETIRED_VIDEO_WATCH_IDS = Object.freeze([
  // Original 10 retired YouTube watch IDs (2026-12-01)
  '7X5iF4ERDcE',
  'IGYA_OwBpYY',
  'JVVD7d59zuE',
  'Qz2tz1JkvfI',
  'bWtzp1aDAUk',
  'gW_J_uIbE20',
  'gy5wNpDc_f4',
  'u_Yk0kC_4c4',
  'xjqzhy4XgkU',
  'xxM8Q76ddHI',
  // Dec 4-7, 2026 GSC All Submitted Pages & All Known Pages 404 / 4xx retired IDs
  '-e0LzDNXE28',
  '00vZjPwyTeA',
  '0LsnshkCkSQ',
  '0b5XUAlkyuc',
  '1ZhDk_dOCd8',
  '2QpUn-DqNn0',
  '2fNVhS5ByCQ',
  '2hO1J1yDiF8',
  '4crSFFpA8Cc',
  '7oxoTHzxSD8',
  '92SifNpqI7w',
  'AvuPShS-aU0',
  'BEDUhsBwidQ',
  'C-QUUH-s8aE',
  'D-5FNo0Gr50',
  'EOoMCT7w8i4',
  'EgYBH95bzcc',
  'F8eRxivgaZM',
  'H9LK7WvDD9U',
  'IijzOOZkxcY',
  'JUmM8LFYiy0',
  'Khrwm408MWU',
  'KqNW3oglGEU',
  'L-IXNyFKbbk',
  'Q8WZ15AY7R8',
  'R0boH_NBVBM',
  'SCQw4LWfxxo',
  'UauXWPGlufk',
  'UerGpwN5ikk',
  'WPidXmxIr44',
  'WXkPMwMZjgs',
  'X2ATJ0P0G6E',
  'YA98wr8wxfc',
  'aEptR2fifgU',
  'anYr45OS5vU',
  'b0zHiXoiVs0',
  'bVAQUcttRyI',
  'cbOcSP2pK0E',
  'dr2uwnzRKP4',
  'eRG3g5qovZA',
  'elTqjp5_LuI',
  'gMDqx0ue1JM',
  'jA3UCgJMpNw',
  'kRNfxbSKmf0',
  'ncNzAIscuSA',
  'ng-MTMw8uv4',
  'niA7P7S_7Fg',
  'pO-KXF2pxlk',
  'q4QVrSpTiao',
  'qKWqnM186I0',
  'r_kNXbCLxWk',
  'trLmZbqlhiE',
  'uLpuN3c1cIA',
  'ux9TpSubTbU',
  'vUB2YRXZmNQ',
  'vdKKGrqoyKk',
  'wSeftfuN7WI',
  'xUcjIQTh0uw',
  'y-KtGPUFC2Q',
  'yWxmnwLr4UQ',
  'ykc8nMyGFME',
  'yl1zW1gO5_Q',
]);

function buildRetiredVideoWatchRedirects() {
  const seen = new Set();
  const rules = [];
  for (const id of RETIRED_VIDEO_WATCH_IDS) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const destination = RETIRED_VIDEO_WATCH_CUSTOM_DESTINATIONS[id] || '/hub/video-library';
    rules.push(
      {
        source: `/hub/video-library/watch/${id}`,
        destination,
        permanent: true,
      },
      {
        source: `/hub/video-library/watch/${id}/:slug*`,
        destination,
        permanent: true,
      }
    );
  }
  return rules;
}

module.exports = {
  RETIRED_VIDEO_WATCH_CUSTOM_DESTINATIONS,
  RETIRED_VIDEO_WATCH_IDS,
  buildRetiredVideoWatchRedirects,
};
