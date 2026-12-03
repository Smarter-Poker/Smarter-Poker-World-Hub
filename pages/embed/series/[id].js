/**
 * Lightweight, zero-chrome embeddable widget showing tournament series facts
 * and upcoming event schedule for any Smarter.Poker Tournament Series.
 * Cross-origin iframe framing is configured via /embed/:path* in next.config.js.
 */
import React, { useEffect } from 'react';
import Head from 'next/head';
import { formatPokerMoney, inferCurrencyForEvent } from '../../../src/lib/poker-near-me/currencyFormat.mjs';
import {
  fetchSeries,
  formatRange,
  isPublicSeries,
  originFrom,
  seriesCacheControl,
  seriesPlace,
} from '../../../src/lib/poker-near-me/seriesSeo.mjs';
import {
  canonicalSeriesRouteId,
  isSyntheticTestSeries,
} from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';

function formatMoneyWithCurrency(val, currency = 'USD') {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (typeof formatPokerMoney === 'function') {
    return formatPokerMoney(n, { currency, freeLabel: 'Free', emptyLabel: null });
  }
  return `$${n.toLocaleString('en-US')}`;
}

function formatEventShortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function SeriesEmbedPage({ series, seriesId, initialTheme = 'dark', initialLimit = 10, gtdOnly = false }) {
  const isLight = initialTheme === 'light';
  const publicSeries = isPublicSeries(series) ? series : null;
  const seriesCurrency = publicSeries ? inferCurrencyForEvent(publicSeries) : 'USD';
  const canonicalUrl = `https://smarter.poker/hub/series/${encodeURIComponent(String(publicSeries?.id || seriesId || ''))}`;
  const place = publicSeries ? seriesPlace(publicSeries) : '';
  const dateRange = publicSeries ? formatRange(publicSeries.startDate, publicSeries.endDate) : '';
  const maxRows = Math.max(1, Math.min(25, Number(initialLimit) || 10));
  const rawEvents = Array.isArray(publicSeries?.events) ? publicSeries.events : [];
  const filteredEvents = gtdOnly
    ? rawEvents.filter((ev) => Number(ev?.guarantee || ev?.guaranteed || 0) > 0)
    : rawEvents;
  const events = filteredEvents.slice(0, maxRows);

  useEffect(() => {
    if (typeof window === 'undefined' || window.parent === window) return;
    const postHeight = () => {
      try {
        const h = document.documentElement?.scrollHeight || document.body?.scrollHeight || 0;
        if (h > 0) window.parent.postMessage({ type: 'pnm-embed-height', surface: 'series', seriesId: String(publicSeries?.id || seriesId || ''), height: h }, '*');
      } catch { /* cross-origin safe */ }
    };
    postHeight();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(postHeight) : null;
    if (ro && document.body) ro.observe(document.body);
    return () => { if (ro) ro.disconnect(); };
  }, [publicSeries?.id, seriesId, events.length]);

  return (
    <>
      <Head>
        <title>{publicSeries ? `${publicSeries.name} Schedule - Smarter.Poker` : 'Poker Tournament Series - Smarter.Poker'}</title>
        <meta name="robots" content="noindex, follow" />
      </Head>
      <div
        className={`pnm-series-embed${isLight ? ' pnm-series-embed-light' : ''}`}
        data-embed-theme={initialTheme}
      >
        <header className="pnm-se-header">
          <div>
            <h1 className="pnm-se-title">{publicSeries?.name || 'Tournament Series Not Found'}</h1>
            {publicSeries && (
              <p className="pnm-se-sub">
                {[place, dateRange].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>
          <a href={canonicalUrl} target="_blank" rel="noopener noreferrer" className="pnm-se-cta">
            Full Schedule
          </a>
        </header>

        {!publicSeries ? (
          <div className="pnm-se-empty">
            This Tournament Series Is Currently Unavailable.
          </div>
        ) : (
          <>
            <div className="pnm-se-stats">
              {publicSeries.mainEventBuyin > 0 && (
                <span className="pnm-se-pill">
                  Main Event: {formatMoneyWithCurrency(publicSeries.mainEventBuyin, seriesCurrency)}
                </span>
              )}
              {publicSeries.mainEventGuaranteed > 0 && (
                <span className="pnm-se-pill">
                  Guarantee: {formatMoneyWithCurrency(publicSeries.mainEventGuaranteed, seriesCurrency)}
                </span>
              )}
              {publicSeries.totalEvents > 0 && (
                <span className="pnm-se-pill">
                  {publicSeries.totalEvents} Events
                </span>
              )}
            </div>

            <section className="pnm-se-card" aria-label="Series Event Schedule">
              <h2 className="pnm-se-section">Scheduled Events</h2>
              {events.length === 0 ? (
                <p className="pnm-se-empty">Full Event Schedule Coming Soon On Smarter.Poker.</p>
              ) : (
                <ul className="pnm-se-list">
                  {events.map((ev, idx) => {
                    const evCurrency = inferCurrencyForEvent(ev) !== 'USD' ? inferCurrencyForEvent(ev) : seriesCurrency;
                    const gtdVal = ev.guarantee || ev.guaranteed;
                    return (
                      <li key={`${ev.number || idx}-${ev.name}`} className="pnm-se-row">
                        <span className="pnm-se-main">
                          {ev.startDate ? `${formatEventShortDate(ev.startDate)}${ev.startTime ? ` ${ev.startTime}` : ''} • ` : ''}
                          {ev.number ? `#${ev.number} ` : ''}
                          {ev.name}
                          {ev.game ? ` (${ev.game})` : ''}
                        </span>
                        <span className="pnm-se-meta">
                          {[
                            ev.buyin ? formatMoneyWithCurrency(ev.buyin, evCurrency) : null,
                            gtdVal ? `${formatMoneyWithCurrency(gtdVal, evCurrency)} Gtd` : null,
                          ].filter(Boolean).join(' • ') || 'Details'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}

        <footer className="pnm-se-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {publicSeries?.id ? (
            <a href={`webcal://smarter.poker/api/poker/series-calendar?id=${encodeURIComponent(String(publicSeries.id))}&inline=1`}>
              Subscribe Calendar Feed
            </a>
          ) : <span />}
          <a href={canonicalUrl} target="_blank" rel="noopener noreferrer">
            Powered By Smarter.Poker - Tournament Series Schedules
          </a>
        </footer>
      </div>

      <style jsx>{`
        .pnm-series-embed {
          min-height: 100vh;
          background: #0b1120;
          color: #e2e8f0;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          padding: 16px;
          box-sizing: border-box;
        }
        .pnm-se-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding-bottom: 12px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.2);
          margin-bottom: 12px;
        }
        .pnm-se-title {
          margin: 0;
          font-size: 18px;
          font-weight: 700;
          color: #f8fafc;
        }
        .pnm-se-sub {
          margin: 4px 0 0;
          font-size: 13px;
          color: #94a3b8;
        }
        .pnm-se-cta {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          padding: 0 14px;
          border-radius: 8px;
          background: #0284c7;
          color: #ffffff;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
          white-space: nowrap;
        }
        .pnm-se-stats {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 12px;
        }
        .pnm-se-pill {
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(56, 189, 248, 0.14);
          border: 1px solid rgba(56, 189, 248, 0.32);
          color: #7dd3fc;
          font-size: 12px;
          font-weight: 600;
        }
        .pnm-se-card {
          background: #111827;
          border: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 10px;
          padding: 12px;
        }
        .pnm-se-section {
          margin: 0 0 10px;
          font-size: 14px;
          font-weight: 700;
          color: #38bdf8;
        }
        .pnm-se-list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .pnm-se-row {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 10px;
          font-size: 13px;
          padding-bottom: 6px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.1);
        }
        .pnm-se-main {
          color: #f1f5f9;
          font-weight: 500;
        }
        .pnm-se-meta {
          color: #7dd3fc;
          font-weight: 600;
          white-space: nowrap;
        }
        .pnm-se-empty {
          font-size: 13px;
          color: #94a3b8;
          margin: 4px 0;
        }
        .pnm-se-footer {
          margin-top: 14px;
          padding-top: 10px;
          border-top: 1px solid rgba(148, 163, 184, 0.16);
          text-align: right;
          font-size: 12px;
        }
        .pnm-se-footer a {
          color: #94a3b8;
          text-decoration: none;
        }
        .pnm-series-embed-light {
          background: #f8fafc;
          color: #0f172a;
        }
        .pnm-series-embed-light .pnm-se-header {
          border-bottom-color: rgba(15, 23, 42, 0.14);
        }
        .pnm-series-embed-light .pnm-se-title {
          color: #0f172a;
        }
        .pnm-series-embed-light .pnm-se-sub,
        .pnm-series-embed-light .pnm-se-empty,
        .pnm-series-embed-light .pnm-se-footer a {
          color: #475569;
        }
        .pnm-series-embed-light .pnm-se-pill {
          background: rgba(2, 132, 199, 0.1);
          border-color: rgba(2, 132, 199, 0.3);
          color: #0369a1;
        }
        .pnm-series-embed-light .pnm-se-card {
          background: #ffffff;
          border-color: rgba(15, 23, 42, 0.12);
        }
        .pnm-series-embed-light .pnm-se-section {
          color: #0369a1;
        }
        .pnm-series-embed-light .pnm-se-row {
          border-bottom-color: rgba(15, 23, 42, 0.08);
        }
        .pnm-series-embed-light .pnm-se-main {
          color: #0f172a;
        }
        .pnm-series-embed-light .pnm-se-meta {
          color: #0284c7;
        }
      `}</style>
    </>
  );
}

export async function getServerSideProps({ params, query, req, res }) {
  const requestedId = String(params?.id ?? '').trim();
  const canonicalId = canonicalSeriesRouteId(requestedId) || requestedId;
  const rawTheme = String(Array.isArray(query?.theme) ? query.theme[0] : (query?.theme || '')).toLowerCase();
  const rawLimit = Number(Array.isArray(query?.limit) ? query.limit[0] : query?.limit);
  const rawGtdOnly = String(Array.isArray(query?.gtdOnly) ? query.gtdOnly[0] : (query?.gtdOnly || '')).toLowerCase();
  const initialTheme = rawTheme === 'light' ? 'light' : 'dark';
  const initialLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.max(1, Math.min(25, Math.trunc(rawLimit))) : 10;
  const gtdOnly = rawGtdOnly === '1' || rawGtdOnly === 'true';

  res.setHeader('Vary', 'Accept-Encoding');

  const { series, status } = await fetchSeries(canonicalId, originFrom(req));
  if (series && isSyntheticTestSeries(series)) {
    res.statusCode = 410;
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    return { props: { series: null, seriesId: canonicalId, initialTheme, initialLimit, gtdOnly } };
  }

  if (status === 'unavailable') {
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
  } else if (status === 'gone') {
    res.statusCode = 410;
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
  } else if (status === 'not-found') {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'public, s-maxage=60');
  } else {
    res.setHeader('Cache-Control', seriesCacheControl(series));
  }

  return {
    props: {
      series: series || null,
      seriesId: canonicalId,
      initialTheme,
      initialLimit,
      gtdOnly,
    },
  };
}
