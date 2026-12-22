import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import { newsImageUrl } from '../../lib/security/imageHosts.js';
import { newsImageFallback } from '../news/newsImageFallback';
import {
  SITE_ORIGIN,
  newsArchivePagePath,
  buildNewsArchiveJsonLd,
} from '../../lib/seo/newsArchiveServer.mjs';

const FALLBACK_THUMB = '/api/news/email-image?fallback=1&m=thumb';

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
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const categories = useMemo(() => {
    const counts = new Map();
    for (const a of articles) {
      const cat = String(a.category || 'Poker News').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return ['All', ...Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k)];
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles.filter((a) => {
      if (selectedCategory !== 'All' && String(a.category || 'Poker News').trim() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = `${a.title || ''} ${a.excerpt || ''} ${a.source_name || ''} ${a.category || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [articles, query, selectedCategory]);

  const isFiltered = query.trim().length > 0 || selectedCategory !== 'All';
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
              <section className="archive-controls" aria-label="Filter News Archive">
                <div className="archive-search-row">
                  <label htmlFor="news-archive-search" className="sr-only">Filter Stories On This Page</label>
                  <input
                    id="news-archive-search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (query)) { e.preventDefault(); e.stopPropagation(); setQuery(''); } }}
                    placeholder="Filter Stories By Headline, Tour, Or Source..."
                    className="archive-search-input"
                  />
                  <span className="archive-count" aria-live="polite">
                    Showing {filteredArticles.length} Of {articles.length} Stories On Page {page}
                  </span>
                </div>
                {categories.length > 1 && (
                  <div className="archive-filter-pills" role="group" aria-label="Filter By Category">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        aria-pressed={selectedCategory === cat}
                        className={`filter-chip ${selectedCategory === cat ? 'active' : ''}`}
                      >
                        {cat}
                      </button>
                    ))}
                    {isFiltered && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          setSelectedCategory('All');
                        }}
                        className="filter-chip reset"
                      >
                        Clear Filters
                      </button>
                    )}
                  </div>
                )}
              </section>

              {filteredArticles.length === 0 ? (
                <section className="archive-state">
                  <h2>No Matching Stories On Page {page}</h2>
                  <p>Try Clearing Your Filter Or Switching To Another Archive Page.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSelectedCategory('All');
                    }}
                    className="filter-chip active"
                  >
                    Show All {articles.length} Stories
                  </button>
                </section>
              ) : (
                <section className="archive-list" aria-label="Published Poker News Articles">
                  {filteredArticles.map((article, idx) => {
                    const thumbSrc = newsImageUrl(article.image_url, { width: 640 }) || FALLBACK_THUMB;
                    return (
                      <article key={article.id} className="archive-card">
                        <Link
                          href={`/hub/article?id=${encodeURIComponent(article.id)}`}
                          className="archive-card-thumb"
                          aria-label={`Read ${article.title}`}
                        >
                          <img
                            src={thumbSrc}
                            alt={article.title}
                            width={320}
                            height={200}
                            loading={idx < 4 ? 'eager' : 'lazy'}
                            decoding="async"
                            {...newsImageFallback(FALLBACK_THUMB)}
                          />
                        </Link>
                        <div className="archive-card-body">
                          <div className="archive-card-meta">
                            <span className="archive-badge">{article.category || 'Poker News'}</span>
                            <span>{article.source_name || 'Smarter.Poker'}</span>
                            {article.published_at && (
                              <time dateTime={article.published_at}>{formatDate(article.published_at)}</time>
                            )}
                            {article.read_time && <span>{article.read_time} Min Read</span>}
                          </div>
                          <h2>
                            <Link href={`/hub/article?id=${encodeURIComponent(article.id)}`}>
                              {article.title}
                            </Link>
                          </h2>
                          {article.excerpt && <p>{article.excerpt}</p>}
                        </div>
                      </article>
                    );
                  })}
                </section>
              )}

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
        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          border: 0;
        }
        .archive-shell {
          min-height: 100dvh;
          background: #050a10;
          color: #f1f5f9;
          padding-bottom: 72px;
          font-family: 'Inter', -apple-system, sans-serif;
        }
        .archive-main {
          max-width: 1020px;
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
          background: linear-gradient(180deg, #0d1826 0%, #09121c 100%);
          border: 1px solid #243b53;
          border-radius: 6px;
          padding: 24px;
          margin-bottom: 18px;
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
          transition: border-color 0.15s ease, background 0.15s ease;
        }
        .archive-quick-links :global(.archive-pill:hover),
        .archive-quick-links :global(.archive-pill:focus-visible) {
          border-color: #60a5fa;
          background: #142c44;
          outline: 2px solid #38bdf8;
          outline-offset: 2px;
        }
        .archive-controls {
          background: #0a121b;
          border: 1px solid #1e3348;
          border-radius: 6px;
          padding: 16px;
          margin-bottom: 18px;
          display: grid;
          gap: 12px;
        }
        .archive-search-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px;
        }
        .archive-search-input {
          flex: 1 1 280px;
          min-height: 44px;
          padding: 0 14px;
          background: #050a10;
          border: 1px solid #2b4c6f;
          border-radius: 4px;
          color: #f8fafc;
          font-size: 14px;
        }
        .archive-search-input:focus-visible {
          outline: 2px solid #38bdf8;
          border-color: #38bdf8;
        }
        .archive-count {
          font-size: 13px;
          color: #94a3b8;
          font-weight: 600;
        }
        .archive-filter-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .filter-chip {
          min-height: 44px;
          padding: 0 14px;
          background: #0f1c2a;
          border: 1px solid #243b53;
          border-radius: 4px;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          text-transform: capitalize;
        }
        .filter-chip.active {
          background: #1d4ed8;
          border-color: #60a5fa;
          color: #ffffff;
        }
        .filter-chip.reset {
          border-color: #38bdf8;
          color: #38bdf8;
        }
        .filter-chip:focus-visible {
          outline: 2px solid #38bdf8;
          outline-offset: 2px;
        }
        .archive-list {
          display: grid;
          gap: 14px;
        }
        .archive-card {
          display: grid;
          grid-template-columns: 200px minmax(0, 1fr);
          gap: 18px;
          align-items: start;
          background: #0a121b;
          border: 1px solid #1e3348;
          border-radius: 6px;
          padding: 16px;
          transition: border-color 0.15s ease, transform 0.15s ease;
        }
        .archive-card:hover {
          border-color: #3b6b96;
          transform: translateY(-1px);
        }
        .archive-card :global(.archive-card-thumb) {
          display: block;
          width: 100%;
          aspect-ratio: 16 / 10;
          overflow: hidden;
          border-radius: 4px;
          border: 1px solid #1e3348;
          background: #071019;
        }
        .archive-card :global(.archive-card-thumb img) {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .archive-card-body {
          min-width: 0;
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
        .archive-card h2 :global(a:hover),
        .archive-card h2 :global(a:focus-visible) {
          color: #38bdf8;
          text-decoration: underline;
          outline: none;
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
        @media (max-width: 680px) {
          .archive-card {
            grid-template-columns: 1fr;
            gap: 12px;
          }
        }
      `}</style>
    </>
  );
}
