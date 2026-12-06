/**
 * Poker News Archive - Page 1 (/hub/news/archive)
 */
import NewsArchivePage from '../../../../src/components/seo/NewsArchivePage';
import {
  NEWS_ARCHIVE_CACHE_CONTROL,
  fetchNewsArchivePage,
} from '../../../../src/lib/seo/newsArchiveServer.mjs';

export async function getServerSideProps({ res }) {
  const result = await fetchNewsArchivePage({ page: 1 });
  if (result.status === 503) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '300');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { articles: [], page: 1, totalPages: 1, totalCount: 0, error: true } };
  }
  res.setHeader('Cache-Control', NEWS_ARCHIVE_CACHE_CONTROL);
  return {
    props: {
      articles: result.articles,
      page: result.page,
      totalPages: result.totalPages,
      totalCount: result.totalCount,
      error: false,
    },
  };
}

export default NewsArchivePage;
