/**
 * Poker Video Library Archive - Paginated (/hub/video-library/archive/[page])
 */
import VideoArchivePage from '../../../../src/components/seo/VideoArchivePage';
import {
  VIDEO_ARCHIVE_CACHE_CONTROL,
  fetchVideoArchivePage,
} from '../../../../src/lib/seo/videoArchiveServer.mjs';
import { parseArchivePageParam } from '../../../../src/lib/seo/newsArchiveServer.mjs';

export async function getServerSideProps({ params = {}, res }) {
  const page = parseArchivePageParam(params.page);
  if (!page) {
    return { notFound: true };
  }
  if (page === 1) {
    return {
      redirect: {
        destination: '/hub/video-library/archive',
        permanent: true,
      },
    };
  }

  const result = await fetchVideoArchivePage({ page });
  if (result.status === 404) {
    return { notFound: true };
  }
  if (result.status === 503) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '300');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { videos: [], page, totalPages: 1, totalCount: 0, error: true } };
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
