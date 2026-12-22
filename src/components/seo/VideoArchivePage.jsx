import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import {
  SITE_ORIGIN,
  videoArchivePagePath,
  buildVideoArchiveJsonLd,
} from '../../lib/seo/videoArchiveServer.mjs';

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

export default function VideoArchivePage({
  videos = [],
  page = 1,
  totalPages = 1,
  totalCount = 0,
  error = false,
}) {
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState('all');

  const filteredVideos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter((v) => {
      if (formatFilter === 'cash_game' && v.type !== 'cash_game') return false;
      if (formatFilter === 'tournament' && v.type === 'cash_game') return false;
      if (!q) return true;
      return `${v.title || ''} ${v.channelName || ''}`.toLowerCase().includes(q);
    });
  }, [videos, query, formatFilter]);

  const isFiltered = query.trim().length > 0 || formatFilter !== 'all';
  const canonicalPath = videoArchivePagePath(page);
  const title =
    page <= 1
      ? 'Poker Video Library Archive - All Curated Videos'
      : `Poker Video Library Archive - Page ${page} Of ${totalPages}`;
  const description =
    page <= 1
      ? `Browse All ${totalCount.toLocaleString('en-US')} Curated Poker Cash Game And Tournament Videos Indexed In The Smarter.Poker Video Library.`
      : `Page ${page} Of ${totalPages} In The Smarter.Poker Video Library Archive Featuring High-Stakes Cash Games, Major Tournaments, And Pro Hand Reviews.`;

  const prevHref = page > 1 ? videoArchivePagePath(page - 1) : null;
  const nextHref = page < totalPages ? videoArchivePagePath(page + 1) : null;
  const jsonLd = !error ? buildVideoArchiveJsonLd({ videos, page, totalCount }) : null;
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
            key="video-archive-jsonld"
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
            <Link href="/hub/video-library">Video Library</Link>
            <span aria-hidden="true">/</span>
            <span>Archive{page > 1 ? ` Page ${page}` : ''}</span>
          </nav>

          <header className="archive-header">
            <p className="archive-eyebrow">Smarter.Poker Video Directory</p>
            <h1>
              {page <= 1
                ? 'Poker Video Library Archive'
                : `Poker Video Library Archive: Page ${page} Of ${totalPages}`}
            </h1>
            <p className="archive-lead">
              Complete Index Of Curated Poker Cash Games, Tournament Broadcasts, And Hand Breakdowns ({totalCount.toLocaleString('en-US')} Curated Videos Across {totalPages} Pages).
            </p>
            <div className="archive-quick-links">
              <Link href="/hub/video-library" className="archive-pill">Open Video Library</Link>
              <Link href="/hub/video-library/channels" className="archive-pill">Poker Channels</Link>
              <Link href="/hub/video-library/players" className="archive-pill">Featured Players</Link>
              <Link href="/hub/news/archive" className="archive-pill">Poker News Archive</Link>
              <Link href="/sitemap" className="archive-pill">Full Site Directory</Link>
            </div>
          </header>

          {error ? (
            <section className="archive-state" role="alert">
              <h2>Video Archive Temporarily Unavailable</h2>
              <p>We Could Not Load The Video Archive Right Now. Please Refresh Or Return To The Video Library.</p>
              <Link href="/hub/video-library" className="archive-pill">Return To Video Library</Link>
            </section>
          ) : (
            <>
              <section className="archive-controls" aria-label="Filter Video Archive">
                <div className="archive-search-row">
                  <label htmlFor="video-archive-search" className="sr-only">Filter Videos On This Page</label>
                  <input
                    id="video-archive-search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (query)) { e.preventDefault(); e.stopPropagation(); setQuery(''); } }}
                    placeholder="Filter Videos By Player, Title, Or Channel..."
                    className="archive-search-input"
                  />
                  <span className="archive-count" aria-live="polite">
                    Showing {filteredVideos.length} Of {videos.length} Videos On Page {page}
                  </span>
                </div>
                <div className="archive-filter-pills" role="group" aria-label="Filter By Poker Format">
                  <button
                    type="button"
                    onClick={() => setFormatFilter('all')}
                    aria-pressed={formatFilter === 'all'}
                    className={`filter-chip ${formatFilter === 'all' ? 'active' : ''}`}
                  >
                    All Formats
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormatFilter('tournament')}
                    aria-pressed={formatFilter === 'tournament'}
                    className={`filter-chip ${formatFilter === 'tournament' ? 'active' : ''}`}
                  >
                    Tournaments
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormatFilter('cash_game')}
                    aria-pressed={formatFilter === 'cash_game'}
                    className={`filter-chip ${formatFilter === 'cash_game' ? 'active' : ''}`}
                  >
                    Cash Games
                  </button>
                  {isFiltered && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setFormatFilter('all');
                      }}
                      className="filter-chip reset"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </section>

              {filteredVideos.length === 0 ? (
                <section className="archive-state">
                  <h2>No Matching Videos On Page {page}</h2>
                  <p>Try Clearing Your Filter Or Switching To Another Archive Page.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setFormatFilter('all');
                    }}
                    className="filter-chip active"
                  >
                    Show All {videos.length} Videos
                  </button>
                </section>
              ) : (
                <section className="archive-grid" aria-label="Curated Poker Videos">
                  {filteredVideos.map((video, idx) => (
                    <article key={video.id} className="archive-card">
                      {video.thumbnail && (
                        <Link href={video.href} className="archive-thumb" aria-label={`Watch ${video.title}`}>
                          <img
                            src={video.thumbnail}
                            alt={video.title}
                            width={320}
                            height={180}
                            loading={idx < 6 ? 'eager' : 'lazy'}
                            decoding="async"
                            onError={(ev) => {
                              ev.currentTarget.style.display = 'none';
                            }}
                          />
                        </Link>
                      )}
                      <div className="archive-card-pad">
                        <div className="archive-card-meta">
                          <span className="archive-badge">{video.channelName}</span>
                          <span>{video.type === 'cash_game' ? 'Cash Game' : 'Tournament'}</span>
                          {video.published_at && (
                            <time dateTime={video.published_at}>{formatDate(video.published_at)}</time>
                          )}
                        </div>
                        <h2>
                          <Link href={video.href}>{video.title}</Link>
                        </h2>
                      </div>
                    </article>
                  ))}
                </section>
              )}

              {totalPages > 1 && (
                <nav className="archive-pagination" aria-label="Video Archive Pagination">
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
                            href={videoArchivePagePath(num)}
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
          max-width: 1100px;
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
        .archive-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
          gap: 16px;
        }
        .archive-card {
          background: #0a121b;
          border: 1px solid #1e3348;
          border-radius: 6px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          transition: border-color 0.15s ease, transform 0.15s ease;
        }
        .archive-card:hover {
          border-color: #3b6b96;
          transform: translateY(-2px);
        }
        .archive-card :global(.archive-thumb) {
          display: block;
          width: 100%;
          aspect-ratio: 16 / 9;
          background: #071019;
          border-bottom: 1px solid #1e3348;
          overflow: hidden;
        }
        .archive-card :global(.archive-thumb img) {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .archive-card-pad {
          padding: 14px 16px 16px;
        }
        .archive-card-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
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
          font-size: 11px;
        }
        .archive-card h2 {
          margin: 0;
          font-size: 15px;
          line-height: 1.4;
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
