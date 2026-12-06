import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import {
  SITE_ORIGIN,
  newsArchivePagePath,
  buildNewsArchiveJsonLd,
} from '../../lib/seo/newsArchiveServer.mjs';

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function buildPageWindow(current, total) {
  const pages = new Set([1, total]);
  for (let p = Math.max(1, current - 2); p <= Math.min(total, current + 2); p += 1) {
    pages.add(p);
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export default function NewsArchivePage({
  articles = [],
  page = 1,
  totalPages = 1,
  totalCount = 0,
  error = false,
}) {
  const canonicalPath = newsArchivePagePath(page);
  const title =
    page <= 1
      ? 'Poker News Archive - All Published Stories'
      : `Poker News Archive - Page ${page} Of ${totalPages}`;
  const description =
    page <= 1
      ? `Browse All ${totalCount.toLocaleString('en-US')} Published Poker News Stories, Tournament Recaps, And Strategy Articles Indexed On Smarter.Poker.`
      : `Page ${page} Of ${totalPages} In The Smarter.Poker News Archive Featuring Live Tournament Reports, Industry Updates, And Poker Strategy Coverage.`;

  const prevHref = page > 1 ? newsArchivePagePath(page - 1) : null;
  const nextHref = page < totalPages ? newsArchivePagePath(page + 1) : null;
  const jsonLd = !error ? buildNewsArchiveJsonLd({ articles, page, totalCount }) : null;
  const pageWindow = buildPageWindow(page, totalPages);

  return (
    <>
      <SEOHead
        title={title}
        description={description}
        canonical={canonicalPath}
        noindex={Boolean(error)}
      />
      <Head>
        {prevHref && <link rel="prev" href={`${SITE_ORIGIN}${prevHref}`} />}
        {nextHref && <link rel="next" href={`${SITE_ORIGIN}${nextHref}`} />}
        {jsonLd && (
          <script
            type="application/ld+json"
            key="news-archive-jsonld"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
            }}
          />
        )}
      </Head>

      <div className="archive-shell">
        <UniversalHeader pageDepth={2} />
        <main className="archive-main">
          <nav className="archive-crumb" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href="/hub/news">Poker News</Link>
            <span aria-hidden="true">/</span>
            <span>Archive{page > 1 ? ` Page ${page}` : ''}</span>
          </nav>

          <header className="archive-header">
            <p className="archive-eyebrow">Smarter.Poker News Directory</p>
            <h1>
              {page <= 1
                ? 'Poker News Archive'
                : `Poker News Archive: Page ${page} Of ${totalPages}`}
            </h1>
            <p className="archive-lead">
              Every Published Poker Tournament Report, Industry Dispatch, And Strategy Story Indexed On Smarter.Poker ({totalCount.toLocaleString('en-US')} Published Stories Across {totalPages} Pages).
            </p>
            <div className="archive-quick-links">
              <Link href="/hub/news" className="archive-pill">Live News Feed</Link>
              <Link href="/hub/video-library/archive" className="archive-pill">Video Library Archive</Link>
              <Link href="/hub/poker-series" className="archive-pill">Live Series Schedules</Link>
              <Link href="/sitemap" className="archive-pill">Full Site Directory</Link>
            </div>
          </header>

          {error ? (
            <section className="archive-state" role="alert">
              <h2>Archive Temporarily Unavailable</h2>
              <p>We Could Not Load The News Archive Right Now. Please Refresh Or Return To Live Poker News.</p>
              <Link href="/hub/news" className="archive-pill">Return To Live Poker News</Link>
            </section>
          ) : (
            <>
              <section className="archive-list" aria-label="Published Poker News Articles">
                {articles.map((article) => (
                  <article key={article.id} className="archive-card">
                    <div className="archive-card-meta">
                      <span className="archive-badge">{article.category || 'Poker News'}</span>
                      <span>{article.source_name || 'Smarter.Poker'}</span>
                      {article.published_at && (
                        <time dateTime={article.published_at}>{formatDate(article.published_at)}</time>
                      )}
                      <span>{article.read_time || 3} Min Read</span>
                    </div>
                    <h2>
                      <Link href={`/hub/article?id=${encodeURIComponent(article.id)}`}>
                        {article.title}
                      </Link>
                    </h2>
                    {article.excerpt && <p>{article.excerpt}</p>}
                  </article>
                ))}
              </section>

              {totalPages > 1 && (
                <nav className="archive-pagination" aria-label="News Archive Pagination">
                  {prevHref ? (
                    <Link href={prevHref} className="page-btn">Previous Page</Link>
                  ) : (
                    <span className="page-btn disabled" aria-disabled="true">Previous Page</span>
                  )}

                  <div className="page-numbers">
                    {pageWindow.map((num, idx) => {
                      const prevNum = pageWindow[idx - 1];
                      const showGap = prevNum && num - prevNum > 1;
                      return (
                        <React.Fragment key={num}>
                          {showGap && <span className="page-gap" aria-hidden="true">...</span>}
                          <Link
                            href={newsArchivePagePath(num)}
                            className={`page-num ${num === page ? 'active' : ''}`}
                            aria-current={num === page ? 'page' : undefined}
                          >
                            {num}
                          </Link>
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {nextHref ? (
                    <Link href={nextHref} className="page-btn">Next Page</Link>
                  ) : (
                    <span className="page-btn disabled" aria-disabled="true">Next Page</span>
                  )}
                </nav>
              )}
            </>
          )}
        </main>
      </div>

      <style jsx>{`
        .archive-shell {
          min-height: 100dvh;
          background: #050a10;
          color: #f1f5f9;
          padding-bottom: 72px;
          font-family: 'Inter', -apple-system, sans-serif;
        }
        .archive-main {
          max-width: 980px;
          margin: 0 auto;
          padding: 24px 20px 64px;
        }
        .archive-crumb {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 13px;
          color: #94a3b8;
          margin-bottom: 16px;
        }
        .archive-crumb :global(a) {
          color: #60a5fa;
          text-decoration: none;
        }
        .archive-header {
          background: #0b141f;
          border: 1px solid #243b53;
          border-radius: 6px;
          padding: 24px;
          margin-bottom: 24px;
        }
        .archive-eyebrow {
          margin: 0 0 8px;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #38bdf8;
        }
        .archive-header h1 {
          margin: 0 0 10px;
          font-size: clamp(24px, 4vw, 34px);
          line-height: 1.2;
          color: #ffffff;
        }
        .archive-lead {
          margin: 0 0 18px;
          font-size: 15px;
          line-height: 1.6;
          color: #cbd5e1;
        }
        .archive-quick-links {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }
        .archive-quick-links :global(.archive-pill),
        .archive-state :global(.archive-pill) {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          padding: 0 14px;
          background: #102030;
          border: 1px solid #2b4c6f;
          border-radius: 4px;
          color: #e2e8f0;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
        }
        .archive-list {
          display: grid;
          gap: 14px;
        }
        .archive-card {
          background: #0a121b;
          border: 1px solid #1e3348;
          border-radius: 6px;
          padding: 18px 20px;
        }
        .archive-card-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
          font-size: 12px;
          color: #94a3b8;
          margin-bottom: 8px;
        }
        .archive-badge {
          padding: 2px 8px;
          background: #10263b;
          border: 1px solid #284c6e;
          border-radius: 4px;
          color: #38bdf8;
          font-weight: 700;
          text-transform: uppercase;
          font-size: 11px;
        }
        .archive-card h2 {
          margin: 0 0 8px;
          font-size: 18px;
          line-height: 1.35;
        }
        .archive-card h2 :global(a) {
          color: #f8fafc;
          text-decoration: none;
        }
        .archive-card h2 :global(a:hover) {
          color: #38bdf8;
          text-decoration: underline;
        }
        .archive-card p {
          margin: 0;
          font-size: 14px;
          line-height: 1.6;
          color: #cbd5e1;
        }
        .archive-pagination {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-top: 28px;
          padding-top: 20px;
          border-top: 1px solid #1e3348;
        }
        .archive-pagination :global(.page-btn) {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 44px;
          padding: 0 16px;
          background: #102030;
          border: 1px solid #2b4c6f;
          border-radius: 4px;
          color: #f1f5f9;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
        }
        .archive-pagination .disabled {
          opacity: 0.45;
          cursor: default;
        }
        .page-numbers {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .page-numbers :global(.page-num) {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 44px;
          min-height: 44px;
          padding: 0 10px;
          background: #0a121b;
          border: 1px solid #1e3348;
          border-radius: 4px;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
        }
        .page-numbers :global(.page-num.active) {
          background: #1d4ed8;
          border-color: #60a5fa;
          color: #ffffff;
        }
        .page-gap {
          color: #64748b;
          padding: 0 4px;
        }
        .archive-state {
          background: #0b141f;
          border: 1px solid #243b53;
          border-radius: 6px;
          padding: 28px;
          text-align: center;
        }
      `}</style>
    </>
  );
}
