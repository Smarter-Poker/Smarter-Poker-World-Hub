/**
 * Poker News Archive - Paginated (/hub/news/archive/[page])
 */
import NewsArchivePage from '../../../../src/components/seo/NewsArchivePage';
import {
  NEWS_ARCHIVE_CACHE_CONTROL,
  parseArchivePageParam,
  fetchNewsArchivePage,
} from '../../../../src/lib/seo/newsArchiveServer.mjs';

export async function getServerSideProps({ params = {}, res }) {
  const page = parseArchivePageParam(params.page);
  if (!page) {
    return { notFound: true };
  }
  if (page === 1) {
    return {
      redirect: {
        destination: '/hub/news/archive',
        permanent: true,
      },
    };
  }

  const result = await fetchNewsArchivePage({ page });
  if (result.status === 404) {
    return { notFound: true };
  }
  if (result.status === 503) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '300');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { articles: [], page, totalPages: 1, totalCount: 0, error: true } };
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
