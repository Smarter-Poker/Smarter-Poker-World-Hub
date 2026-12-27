/** VideoObject markup and sitemap entries for src/content/product/videos.mjs. */
import { PRODUCT_VIDEOS, videoFile, videoSeconds, youtubeUrl } from '../../content/product/videos.mjs';

const ORIGIN = 'https://smarter.poker';

export function buildProductVideoSchema(item) {
  const watchPage = `${ORIGIN}${item.pages[0]}`;
  const youtube = youtubeUrl(item);
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    '@id': `${watchPage}#video-${item.slug}`,
    url: `${watchPage}#video-${item.slug}`,
    name: item.title,
    description: item.description,
    thumbnailUrl: `${ORIGIN}${videoFile(item, 'poster')}`,
    contentUrl: `${ORIGIN}${videoFile(item, 'mp4')}`,
    ...(youtube ? { embedUrl: `https://www.youtube.com/embed/${item.youtubeId}`, sameAs: youtube } : {}),
    duration: item.duration,
    uploadDate: `${item.uploadDate}T12:00:00Z`,
    width: item.width,
    height: item.height,
    inLanguage: 'en-US',
    isAccessibleForFree: true,
    transcript: item.transcript.join(' '),
    caption: {
      '@type': 'MediaObject',
      contentUrl: `${ORIGIN}${videoFile(item, 'captions')}`,
      encodingFormat: 'text/vtt',
      inLanguage: 'en-US',
    },
    publisher: { '@type': 'Organization', name: 'Smarter.Poker', url: ORIGIN },
  };
}

/** One entry per video, at its watch page. */
export function listProductVideoSitemapEntries(origin = ORIGIN) {
  return PRODUCT_VIDEOS.map((item) => ({
    slug: item.slug,
    loc: `${origin}${item.pages[0]}`,
    lastmod: item.uploadDate,
    title: item.title,
    description: item.description,
    thumbnailLoc: `${origin}${videoFile(item, 'poster')}`,
    contentLoc: `${origin}${videoFile(item, 'mp4')}`,
    seconds: videoSeconds(item),
    uploadDate: `${item.uploadDate}T12:00:00Z`,
  }));
}
