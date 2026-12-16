import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { getVenueOpenStatus } from '../../../src/lib/poker-near-me/openNow.mjs';

/**
 * Lightweight, zero-chrome embeddable widget showing live cash games and
 * upcoming daily tournaments for any Poker Near Me venue.
 * Cross-origin iframe framing is configured via /embed/:path* in next.config.js.
 *
 * Embed snippet:
 *   <iframe src="https://smarter.poker/embed/poker-venue/bellagio-poker-room" width="100%" height="460" style="border:0;border-radius:12px;" loading="lazy"></iframe>
 */
export default function PokerVenueEmbedPage({ initialSlug, initialTheme = 'dark', initialView = 'both', initialLimit = 6 }) {
  const [venue, setVenue] = useState(null);
  const [liveGames, setLiveGames] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [commanderPromos, setCommanderPromos] = useState([]);
  const [commanderActiveTournaments, setCommanderActiveTournaments] = useState([]);
  const [commanderHighHands, setCommanderHighHands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const showCash = initialView !== 'tournaments';
  const showTournaments = initialView !== 'cash';
  const isLight = initialTheme === 'light';
  const rowLimit = Math.max(1, Math.min(25, Number(initialLimit) || 6));

  useEffect(() => {
    if (typeof window === 'undefined' || window.parent === window) return;
    const postHeight = () => {
      try {
        const h = document.documentElement?.scrollHeight || document.body?.scrollHeight || 0;
        if (h > 0) window.parent.postMessage({ type: 'pnm-embed-height', surface: 'poker-venue', slug: initialSlug, height: h }, '*');
      } catch { /* cross-origin safe */ }
    };
    postHeight();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(postHeight) : null;
    if (ro && document.body) ro.observe(document.body);
    return () => { if (ro) ro.disconnect(); };
  }, [initialSlug, loading, liveGames.length, tournaments.length, commanderPromos.length, commanderActiveTournaments.length, commanderHighHands.length]);

  useEffect(() => {
    if (!initialSlug) {
      setError('Poker Room Not Specified.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setVenue(null);
    setLiveGames([]);
    setTournaments([]);
    setCommanderPromos([]);
    setCommanderActiveTournaments([]);
    setCommanderHighHands([]);

    fetch(`/api/poker/venues?id=${encodeURIComponent(initialSlug)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(async (payload) => {
        if (cancelled) return;
        const rawData = Array.isArray(payload?.data) ? payload.data[0] : payload?.data;
        const v = rawData || payload?.venue || null;
        if (!v || !v.id) {
          setError('Poker Room Not Found');
          setLoading(false);
          return;
        }
        setVenue(v);
        const isNumericId = /^\d+$/.test(String(v.id));
        const dtVenueParam = isNumericId
          ? String(v.id)
          : (v.venue_type === 'home_game' ? `home_game_${v.id}` : null);
        const [ltRes, dtRes, cmdPubRes] = await Promise.all([
          showCash && isNumericId
            ? fetch(`/api/poker/live-tables?venue_id=${encodeURIComponent(v.id)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : Promise.resolve(null),
          showTournaments && dtVenueParam
            ? fetch(`/api/poker/daily-tournaments?venue_id=${encodeURIComponent(dtVenueParam)}&compact=1&limit=${rowLimit}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : Promise.resolve(null),
          v.commander_enabled && isNumericId
            ? fetch(`/api/public/venue/${encodeURIComponent(v.id)}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        const matchedLive = Array.isArray(ltRes?.venues)
          ? ltRes.venues.find((lv) => String(lv.venue_id) === String(v.id)) || null
          : null;
        setLiveGames(Array.isArray(matchedLive?.games) ? matchedLive.games.slice(0, rowLimit) : []);
        const cmdData = cmdPubRes?.success ? cmdPubRes.data : null;
        const cmdActive = Array.isArray(cmdData?.active_tournaments) ? cmdData.active_tournaments : [];
        const cmdUpcoming = Array.isArray(cmdData?.upcoming_tournaments) ? cmdData.upcoming_tournaments : [];
        const cmdPromos = Array.isArray(cmdData?.promotions) ? cmdData.promotions : [];
        const cmdHighHands = Array.isArray(cmdData?.high_hands) ? cmdData.high_hands : [];
        setCommanderActiveTournaments(cmdActive.slice(0, 4));
        setCommanderPromos(cmdPromos.slice(0, 4));
        setCommanderHighHands(cmdHighHands.slice(0, 4));
        const dtList = Array.isArray(dtRes?.tournaments) ? dtRes.tournaments : [];
        const safeVenueTz = (() => {
          const tz = v?.timezone || 'America/Chicago';
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
            return tz;
          } catch {
            return 'America/Chicago';
          }
        })();
        const normSlot = (s) => String(s || '').toLowerCase().replace(/^0(\d)/, '$1').replace(/\s+/g, '');
        const mappedCmdUpcoming = cmdUpcoming.map((ct) => ({
          id: `cmd_up_${ct.id}`,
          commander_tournament_id: ct.id,
          tournament_name: ct.name || 'Club Commander Tournament',
          buy_in: ct.buyin_amount != null ? Number(ct.buyin_amount) + Number(ct.buyin_fee || 0) : null,
          guaranteed: Number(ct.guaranteed_pool || 0) || null,
          starting_stack: Number(ct.starting_chips || 0) || null,
          start_time: ct.scheduled_start
            ? new Date(ct.scheduled_start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: safeVenueTz })
            : null,
          is_commander_tournament: true,
        }));
        // Commander upcoming tournaments merge alongside daily rows, winning on slot collision.
        const cmdSlots = new Set(mappedCmdUpcoming.map((cu) => normSlot(cu.start_time)).filter(Boolean));
        const mergedTournaments = [
          ...mappedCmdUpcoming,
          ...dtList.filter((dt) => !dt.is_commander_tournament && !cmdSlots.has(normSlot(dt.start_time))),
        ];
        setTournaments(mergedTournaments.slice(0, rowLimit));
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable To Load Room Schedule Right Now.');
          setLoading(false);
        }
      });

    return () => { cancelled = true; };
  }, [initialSlug, showCash, showTournaments, rowLimit]);

  const openStatus = venue ? getVenueOpenStatus(venue) : null;
  const embedRefParam = venue?.id ? `?ref=embed_${encodeURIComponent(String(venue.id))}` : '';
  const venueUrl = venue?.slug
    ? `https://smarter.poker/hub/venues/${encodeURIComponent(venue.slug)}${embedRefParam}`
    : `https://smarter.poker/hub/venues/${encodeURIComponent(initialSlug || '')}${embedRefParam}`;
  const waitlistUrl = venue?.commander_enabled && venue?.id
    ? `https://smarter.poker/hub/commander/waitlist/${encodeURIComponent(String(venue.id))}${embedRefParam}`
    : null;

  return (
    <>
      <Head>
        <title>{venue ? `${venue.name} Live Games & Tournaments - Smarter.Poker` : 'Poker Room Live Schedule - Smarter.Poker'}</title>
        <meta name="robots" content="noindex, follow" />
      </Head>
      <div className={`pnm-embed-shell${isLight ? ' pnm-embed-theme-light' : ''}`} data-embed-theme={initialTheme} data-embed-view={initialView}>
        <header className="pnm-embed-header">
          <div>
            <h1 className="pnm-embed-title">{venue?.name || 'Poker Room Schedule'}</h1>
            {venue && (
              <p className="pnm-embed-sub">
                {[venue.city, venue.state].filter(Boolean).join(', ')}
                {openStatus && openStatus.state !== 'unknown' ? ` • ${openStatus.label}` : ''}
              </p>
            )}
          </div>
          <a href={venueUrl} target="_blank" rel="noopener noreferrer" className="pnm-embed-link">
            Full Room Profile
          </a>
        </header>

        {loading && <div className="pnm-embed-empty">Loading Live Games And Daily Schedule...</div>}
        {!loading && error && <div className="pnm-embed-empty">{error}</div>}

        {!loading && !error && venue && (
          <div className="pnm-embed-grid">
            {showCash && (
            <section className="pnm-embed-card">
              <h2 className="pnm-embed-section-title">Cash Games Spread</h2>
              {liveGames.length === 0 ? (
                <p className="pnm-embed-muted">Check Full Profile For Current Cash Game List.</p>
              ) : (
                <ul className="pnm-embed-list">
                  {liveGames.map((g, idx) => {
                    const count = Number(g.tables_running) || 0;
                    const wait = Number(g.players_waiting) || 0;
                    const showCount = g.live_count_known && count > 0;
                    const isEst = Boolean(g.is_simulated || g.observation_kind === 'estimated');
                    const countLabel = showCount
                      ? `${isEst ? '~' : ''}${count} ${count === 1 ? 'Table' : 'Tables'}${isEst ? ' (Est.)' : ''}${wait > 0 ? ` • ${wait} Wait` : ''}`
                      : 'Spread';
                    return (
                      <li key={`${g.game}-${idx}`} className="pnm-embed-row">
                        <span className="pnm-embed-row-main">{g.canonical?.canonicalLabel || g.game}</span>
                        <span className="pnm-embed-row-meta">{countLabel}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {waitlistUrl && (
                <div style={{ marginTop: 10 }}>
                  <a
                    href={waitlistUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pnm-embed-link"
                    style={{ display: 'inline-block', minHeight: 44, lineHeight: '24px' }}
                  >
                    Join Live Waitlist
                  </a>
                </div>
              )}
            </section>
            )}

            {showTournaments && (
            <section className="pnm-embed-card">
              <h2 className="pnm-embed-section-title">Daily Tournaments</h2>
              {commanderActiveTournaments.length > 0 && (
                <ul className="pnm-embed-list" style={{ marginBottom: 10 }}>
                  {commanderActiveTournaments.map((at, idx) => (
                    <li key={`active-${at.id || idx}`} className="pnm-embed-row">
                      <span className="pnm-embed-row-main">
                        <strong>Live Now:</strong> {at.name || 'Club Commander Tournament'}
                      </span>
                      <span className="pnm-embed-row-meta">
                        {Number(at.current_level) > 0 ? `Lvl ${at.current_level} • ` : ''}
                        {Number(at.current_entries) > 0 ? `${at.current_entries} Entries` : 'Running'}
                        {at.late_reg_open ? ' • Late Reg Open' : ''}
                        {at.id ? (
                          <>
                            {' • '}
                            <a
                              href={`https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(at.id))}/clock${embedRefParam}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 700 }}
                            >
                              Live Clock
                            </a>
                            {(['scheduled', 'registering', 'registration'].includes(at.status) || at.late_reg_open === true) ? (
                              <>
                                {' • '}
                                <a
                                  href={`https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(at.id))}/register${embedRefParam}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 700 }}
                                >
                                  Pre-Register
                                </a>
                              </>
                            ) : null}
                          </>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {tournaments.length === 0 ? (
                commanderActiveTournaments.length === 0 ? (
                  <p className="pnm-embed-muted">No Scheduled Daily Tournaments Listed Today.</p>
                ) : null
              ) : (
                <ul className="pnm-embed-list">
                  {tournaments.map((t, idx) => {
                    const pdfUrl = t.structure_sheet_url && /^https?:\/\//i.test(String(t.structure_sheet_url).trim())
                      ? String(t.structure_sheet_url).trim()
                      : null;
                    const extras = [
                      t.structure_speed || null,
                      Number(t.starting_stack) > 0 ? `${Number(t.starting_stack).toLocaleString()} Chips` : null,
                    ].filter(Boolean).join(' • ');
                    return (
                      <li key={`${t.id || idx}`} className="pnm-embed-row">
                        <span className="pnm-embed-row-main">
                          {t.start_time ? `${t.start_time} - ` : ''}
                          {t.tournament_name || t.game_type || 'Daily Tournament'}
                          {extras ? <span style={{ display: 'block', fontSize: 12, opacity: 0.78 }}>{extras}</span> : null}
                        </span>
                        <span className="pnm-embed-row-meta">
                          {t.buy_in === 0 ? 'Freeroll' : t.buy_in ? `$${Number(t.buy_in).toLocaleString()}` : 'TBA'}
                          {Number(t.guaranteed) > 0 ? ` • $${Number(t.guaranteed).toLocaleString()} GTD` : ''}
                          {t.commander_tournament_id ? (
                            <>
                              {' • '}
                              <a
                                href={`https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(t.commander_tournament_id))}/register${embedRefParam}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 700 }}
                              >
                                Pre-Register
                              </a>
                            </>
                          ) : null}
                          {pdfUrl ? (
                            <>
                              {' • '}
                              <a href={pdfUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>
                                PDF
                              </a>
                            </>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            )}

            {commanderPromos.length > 0 && (
            <section className="pnm-embed-card">
              <h2 className="pnm-embed-section-title">Live Room Promotions</h2>
              <ul className="pnm-embed-list">
                {commanderPromos.map((pr, idx) => (
                  <li key={`promo-${pr.id || idx}`} className="pnm-embed-row">
                    <span className="pnm-embed-row-main">{pr.name || pr.title || 'Room Promotion'}</span>
                    <span className="pnm-embed-row-meta">{pr.prize_value ? `$${Number(pr.prize_value).toLocaleString()}` : 'Active'}</span>
                  </li>
                ))}
              </ul>
            </section>
            )}

            {commanderHighHands.length > 0 && (
            <section className="pnm-embed-card" data-testid="embed-commander-high-hands">
              <h2 className="pnm-embed-section-title">Verified High Hands</h2>
              <ul className="pnm-embed-list">
                {commanderHighHands.map((hh, idx) => (
                  <li key={`hh-${hh.id || idx}`} className="pnm-embed-row">
                    <span className="pnm-embed-row-main">
                      {hh.hand_description || hh.hand_rank || 'Verified High Hand'}
                      {hh.cards ? ` (${hh.cards})` : ''}
                    </span>
                    <span className="pnm-embed-row-meta">
                      {Number(hh.prize_amount) > 0 ? `$${Number(hh.prize_amount).toLocaleString()}` : 'Verified'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            )}
          </div>
        )}

        <footer className="pnm-embed-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {venue?.id && /^\d+$/.test(String(venue.id)) ? (
            <a href={`webcal://smarter.poker/api/poker/calendar-feed?venue_id=${encodeURIComponent(String(venue.id))}&ref=${encodeURIComponent(`embed_${venue.id}`)}`}>
              Subscribe Calendar Feed
            </a>
          ) : <span />}
          <a href={venueUrl} target="_blank" rel="noopener noreferrer">
            Powered By Smarter.Poker - Live Poker Near Me
          </a>
        </footer>
      </div>

      <style jsx>{`
        .pnm-embed-shell {
          min-height: 100vh;
          background: #0b1120;
          color: #e2e8f0;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          padding: 16px;
          box-sizing: border-box;
        }
        .pnm-embed-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding-bottom: 12px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.2);
          margin-bottom: 14px;
        }
        .pnm-embed-title {
          margin: 0;
          font-size: 18px;
          font-weight: 700;
          color: #f8fafc;
        }
        .pnm-embed-sub {
          margin: 4px 0 0;
          font-size: 13px;
          color: #94a3b8;
        }
        .pnm-embed-link {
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
        .pnm-embed-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
          gap: 12px;
        }
        .pnm-embed-card {
          background: #111827;
          border: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 10px;
          padding: 12px;
        }
        .pnm-embed-section-title {
          margin: 0 0 10px;
          font-size: 14px;
          font-weight: 700;
          color: #38bdf8;
        }
        .pnm-embed-list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .pnm-embed-row {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 8px;
          font-size: 13px;
          padding-bottom: 6px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.1);
        }
        .pnm-embed-row-main {
          color: #f1f5f9;
          font-weight: 500;
        }
        .pnm-embed-row-meta {
          color: #7dd3fc;
          font-weight: 600;
          white-space: nowrap;
        }
        .pnm-embed-empty,
        .pnm-embed-muted {
          font-size: 13px;
          color: #94a3b8;
          margin: 4px 0;
        }
        .pnm-embed-footer {
          margin-top: 14px;
          padding-top: 10px;
          border-top: 1px solid rgba(148, 163, 184, 0.16);
          text-align: right;
          font-size: 12px;
        }
        .pnm-embed-footer a {
          color: #94a3b8;
          text-decoration: none;
        }
        .pnm-embed-theme-light {
          background: #f8fafc;
          color: #0f172a;
        }
        .pnm-embed-theme-light .pnm-embed-header {
          border-bottom-color: rgba(15, 23, 42, 0.14);
        }
        .pnm-embed-theme-light .pnm-embed-title {
          color: #0f172a;
        }
        .pnm-embed-theme-light .pnm-embed-sub,
        .pnm-embed-theme-light .pnm-embed-empty,
        .pnm-embed-theme-light .pnm-embed-muted,
        .pnm-embed-theme-light .pnm-embed-footer a {
          color: #475569;
        }
        .pnm-embed-theme-light .pnm-embed-card {
          background: #ffffff;
          border-color: rgba(15, 23, 42, 0.12);
        }
        .pnm-embed-theme-light .pnm-embed-section-title {
          color: #0369a1;
        }
        .pnm-embed-theme-light .pnm-embed-row {
          border-bottom-color: rgba(15, 23, 42, 0.08);
        }
        .pnm-embed-theme-light .pnm-embed-row-main {
          color: #0f172a;
        }
        .pnm-embed-theme-light .pnm-embed-row-meta {
          color: #0284c7;
        }
      `}</style>
    </>
  );
}

export async function getServerSideProps(context) {
  const slug = String(context.params?.slug || '').trim();
  const rawTheme = String(Array.isArray(context.query?.theme) ? context.query.theme[0] : (context.query?.theme || '')).toLowerCase();
  const rawView = String(Array.isArray(context.query?.view) ? context.query.view[0] : (context.query?.view || '')).toLowerCase();
  const rawLimit = Number(Array.isArray(context.query?.limit) ? context.query.limit[0] : context.query?.limit);
  const initialTheme = rawTheme === 'light' ? 'light' : 'dark';
  const initialView = ['cash', 'tournaments', 'both'].includes(rawView) ? rawView : 'both';
  const initialLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.max(1, Math.min(25, Math.trunc(rawLimit))) : 6;
  context.res.setHeader('Vary', 'Accept-Encoding');
  context.res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
  return {
    props: { initialSlug: slug, initialTheme, initialView, initialLimit },
  };
}
