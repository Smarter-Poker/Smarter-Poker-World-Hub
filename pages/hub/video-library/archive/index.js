/**
 * Poker Video Library Archive - Page 1 (/hub/video-library/archive)
 */
import VideoArchivePage from '../../../../src/components/seo/VideoArchivePage';
import {
  VIDEO_ARCHIVE_CACHE_CONTROL,
  fetchVideoArchivePage,
} from '../../../../src/lib/seo/videoArchiveServer.mjs';

export async function getServerSideProps({ res }) {
  const result = await fetchVideoArchivePage({ page: 1 });
  if (result.status === 503) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '300');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { videos: [], page: 1, totalPages: 1, totalCount: 0, error: true } };
  }
  res.setHeader('Cache-Control', VIDEO_ARCHIVE_CACHE_CONTROL);
  return {
    props: {
      videos: result.videos,
      page: result.page,
      totalPages: result.totalPages,
      totalCount: result.totalCount,
      error: false,
    },
  };
}

export default VideoArchivePage;
