import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import { getVenueOpenStatus } from '../../../src/lib/poker-near-me/openNow.mjs';
import { describeVenueVisitorRules, buildVenueNavigationLinks } from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import directorySnapshot from '../../../data/poker-venue-directory-snapshot.json';

const MAX_COMPARE_ROOMS = 4;
const ALL_VENUES = Array.isArray(directorySnapshot)
  ? directorySnapshot
  : (directorySnapshot?.venues || []);
const VENUE_BY_KEY = new Map();
for (const v of ALL_VENUES) {
  if (!v || v.id == null) continue;
  VENUE_BY_KEY.set(String(v.id), v);
  if (v.slug) VENUE_BY_KEY.set(String(v.slug).toLowerCase(), v);
}

const DEFAULT_COMPARE_IDS = ['1828', '2499', '1832'];

export function resolveCompareVenues(rawParam) {
  const rawList = String(rawParam || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const picked = [];
  const seen = new Set();
  for (const key of rawList) {
    const match = VENUE_BY_KEY.get(key) || VENUE_BY_KEY.get(key.toLowerCase());
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      picked.push(match);
      if (picked.length >= MAX_COMPARE_ROOMS) break;
    }
  }
  return picked;
}

export default function PokerRoomComparePage() {
  const router = useRouter();
  const [selectedVenues, setSelectedVenues] = useState(() => resolveCompareVenues(DEFAULT_COMPARE_IDS.join(',')));
  const [searchTerm, setSearchTerm] = useState('');
  const [liveByVenueId, setLiveByVenueId] = useState({});
  const [tourneyCountByVenueId, setTourneyCountByVenueId] = useState({});

  useEffect(() => {
    if (!router.isReady) return;
    const param = router.query.venues;
    if (param) {
      const resolved = resolveCompareVenues(Array.isArray(param) ? param.join(',') : param);
      if (resolved.length > 0) setSelectedVenues(resolved);
    }
  }, [router.isReady, router.query.venues]);

  useEffect(() => {
    if (!selectedVenues.length) return;
    let cancelled = false;
    Promise.all(
      selectedVenues.map(async (v) => {
        const [lt, dt] = await Promise.all([
          fetch(`/api/poker/live-tables?venue_id=${encodeURIComponent(v.id)}&compact=1`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`/api/poker/daily-tournaments?venue_id=${encodeURIComponent(v.id)}&limit=50`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        return {
          id: v.id,
          live: Array.isArray(lt?.venues) ? lt.venues[0] || null : null,
          tournaments: Array.isArray(dt?.tournaments) ? dt.tournaments : [],
        };
      }),
    ).then((results) => {
      if (cancelled) return;
      const nextLive = {};
      const nextT = {};
      for (const r of results) {
        nextLive[r.id] = r.live;
        nextT[r.id] = r.tournaments;
      }
      setLiveByVenueId(nextLive);
      setTourneyCountByVenueId(nextT);
    });
    return () => { cancelled = true; };
  }, [selectedVenues]);

  const searchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q.length < 2) return [];
    const chosenIds = new Set(selectedVenues.map((v) => v.id));
    return ALL_VENUES
      .filter((v) => !chosenIds.has(v.id) && (
        String(v.name || '').toLowerCase().includes(q)
        || String(v.city || '').toLowerCase().includes(q)
        || String(v.state || '').toLowerCase().includes(q)
      ))
      .slice(0, 8);
  }, [searchTerm, selectedVenues]);

  const syncUrl = (nextList) => {
    const ids = nextList.map((v) => v.id).join(',');
    router.replace({ pathname: '/hub/poker-near-me/compare', query: ids ? { venues: ids } : {} }, undefined, { shallow: true });
  };

  const handleAddVenue = (venue) => {
    if (selectedVenues.length >= MAX_COMPARE_ROOMS) return;
    const next = [...selectedVenues, venue];
    setSelectedVenues(next);
    setSearchTerm('');
    syncUrl(next);
  };

  const handleRemoveVenue = (id) => {
    const next = selectedVenues.filter((v) => v.id !== id);
    setSelectedVenues(next);
    syncUrl(next);
  };

  return (
    <>
      <SEOHead
        title="Compare Poker Rooms Side By Side - Smarter.Poker"
        description="Compare live cash games, hours, table counts, daily tournaments, and visitor rules across up to 4 US poker rooms side by side."
        canonical="/hub/poker-near-me/compare"
      />
      <UniversalHeader pageDepth={2} />
      <main className="pnm-cmp-page">
        <div className="pnm-cmp-container">
          <div className="pnm-cmp-topbar">
            <div>
              <Link href="/hub/poker-near-me/lobby" className="pnm-cmp-back">
                Back To Poker Near Me
              </Link>
              <h1 className="pnm-cmp-heading">Compare Poker Rooms Side By Side</h1>
              <p className="pnm-cmp-sub">
                Compare Up To {MAX_COMPARE_ROOMS} Rooms Across Live Games, Hours, Daily Tournaments, And Room Details.
              </p>
            </div>
          </div>

          <div className="pnm-cmp-picker">
            <label htmlFor="pnm-cmp-search" className="pnm-cmp-label">
              Add A Room To Compare ({selectedVenues.length}/{MAX_COMPARE_ROOMS})
            </label>
            <input
              id="pnm-cmp-search"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search By Room Name, City, Or State..."
              disabled={selectedVenues.length >= MAX_COMPARE_ROOMS}
              className="pnm-cmp-input"
            />
            {searchMatches.length > 0 && (
              <ul className="pnm-cmp-suggestions" role="listbox" aria-label="Room Search Results">
                {searchMatches.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      className="pnm-cmp-suggestion-btn"
                      onClick={() => handleAddVenue(v)}
                    >
                      <span>{v.name}</span>
                      <span className="pnm-cmp-suggestion-loc">{[v.city, v.state].filter(Boolean).join(', ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pnm-cmp-live-region" aria-live="polite">
            Comparing {selectedVenues.length} Poker {selectedVenues.length === 1 ? 'Room' : 'Rooms'}
          </div>

          <section className="pnm-cmp-grid" aria-label="Room Comparison Grid">
            {selectedVenues.map((v) => {
              const openInfo = getVenueOpenStatus(v);
              const rules = describeVenueVisitorRules(v);
              const nav = buildVenueNavigationLinks(v);
              const live = liveByVenueId[v.id];
              const tourneys = tourneyCountByVenueId[v.id] || [];
              const avgBuyin = tourneys.length > 0
                ? Math.round(tourneys.reduce((acc, t) => acc + (Number(t.buy_in) || 0), 0) / tourneys.length)
                : null;
              const topGtd = tourneys.reduce((max, t) => Math.max(max, Number(t.guaranteed) || 0), 0);

              return (
                <article key={v.id} className="pnm-cmp-card">
                  <div className="pnm-cmp-card-head">
                    <div>
                      <h2 className="pnm-cmp-room-name">
                        <Link href={`/hub/venues/${encodeURIComponent(v.slug || v.id)}`}>{v.name}</Link>
                      </h2>
                      <p className="pnm-cmp-room-loc">{[v.city, v.state].filter(Boolean).join(', ')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveVenue(v.id)}
                      className="pnm-cmp-remove"
                      aria-label={`Remove ${v.name} From Comparison`}
                    >
                      Remove
                    </button>
                  </div>

                  <dl className="pnm-cmp-metrics">
                    <div className="pnm-cmp-metric-row">
                      <dt>Status</dt>
                      <dd>{openInfo?.label || 'Hours Not Listed'}</dd>
                    </div>
                    <div className="pnm-cmp-metric-row">
                      <dt>Live Games</dt>
                      <dd>
                        {live?.tables_running_total > 0
                          ? `${live.tables_running_total} Tables Running`
                          : live?.games_count > 0
                            ? `${live.games_count} Games Spread`
                            : 'Check Room Page'}
                      </dd>
                    </div>
                    <div className="pnm-cmp-metric-row">
                      <dt>Top Cash Games</dt>
                      <dd>{(live?.top_games || []).slice(0, 3).join(', ') || (Array.isArray(v.games_offered) ? v.games_offered.slice(0, 3).join(', ') : 'Listed On Profile')}</dd>
                    </div>
                    <div className="pnm-cmp-metric-row">
                      <dt>Daily Tournaments</dt>
                      <dd>
                        {tourneys.length > 0
                          ? `${tourneys.length} Scheduled${avgBuyin ? ` • Avg $${avgBuyin}` : ''}${topGtd > 0 ? ` • Up To $${topGtd.toLocaleString()} Gtd` : ''}`
                          : 'None Scheduled Today'}
                      </dd>
                    </div>
                    <div className="pnm-cmp-metric-row">
                      <dt>Tables</dt>
                      <dd>{v.poker_tables ? `${v.poker_tables} Poker Tables` : 'Not Published'}</dd>
                    </div>
                    <div className="pnm-cmp-metric-row">
                      <dt>Venue Type</dt>
                      <dd>{v.venue_type || 'Poker Room'}{rules?.ageRequirement ? ` • ${rules.ageRequirement}` : ''}</dd>
                    </div>
                  </dl>

                  <div className="pnm-cmp-actions">
                    <Link href={`/hub/venues/${encodeURIComponent(v.slug || v.id)}`} className="pnm-cmp-primary-btn">
                      View Full Room
                    </Link>
                    {nav?.googleMapsUrl && (
                      <a href={nav.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="pnm-cmp-secondary-btn">
                        Directions
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        </div>
      </main>

      <style jsx>{`
        .pnm-cmp-page {
          min-height: 100vh;
          background: #0b1120;
          color: #e2e8f0;
          padding: 24px 16px 64px;
        }
        .pnm-cmp-container {
          max-width: 1200px;
          margin: 0 auto;
        }
        .pnm-cmp-back {
          display: inline-block;
          color: #38bdf8;
          font-size: 14px;
          font-weight: 600;
          text-decoration: none;
          margin-bottom: 10px;
        }
        .pnm-cmp-heading {
          margin: 0;
          font-size: 28px;
          font-weight: 800;
          color: #f8fafc;
        }
        .pnm-cmp-sub {
          margin: 8px 0 20px;
          font-size: 14px;
          color: #94a3b8;
        }
        .pnm-cmp-picker {
          position: relative;
          max-width: 520px;
          margin-bottom: 16px;
        }
        .pnm-cmp-label {
          display: block;
          font-size: 13px;
          font-weight: 600;
          color: #cbd5e1;
          margin-bottom: 6px;
        }
        .pnm-cmp-input {
          width: 100%;
          min-height: 44px;
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: #111827;
          color: #f8fafc;
          font-size: 16px;
          box-sizing: border-box;
        }
        .pnm-cmp-suggestions {
          position: absolute;
          z-index: 20;
          left: 0;
          right: 0;
          margin: 4px 0 0;
          padding: 6px;
          list-style: none;
          background: #0f172a;
          border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 10px;
          box-shadow: 0 12px 32px rgba(2, 6, 23, 0.7);
        }
        .pnm-cmp-suggestion-btn {
          width: 100%;
          min-height: 44px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 8px 12px;
          border: none;
          border-radius: 8px;
          background: transparent;
          color: #f1f5f9;
          font-size: 14px;
          cursor: pointer;
          text-align: left;
        }
        .pnm-cmp-suggestion-btn:hover {
          background: rgba(56, 189, 248, 0.14);
        }
        .pnm-cmp-suggestion-loc {
          color: #94a3b8;
          font-size: 13px;
        }
        .pnm-cmp-live-region {
          font-size: 13px;
          color: #7dd3fc;
          font-weight: 600;
          margin-bottom: 14px;
        }
        .pnm-cmp-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 16px;
        }
        .pnm-cmp-card {
          background: #111827;
          border: 1px solid rgba(148, 163, 184, 0.2);
          border-radius: 14px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 14px;
        }
        .pnm-cmp-card-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 10px;
        }
        .pnm-cmp-room-name {
          margin: 0;
          font-size: 17px;
          font-weight: 700;
        }
        .pnm-cmp-room-name a {
          color: #f8fafc;
          text-decoration: none;
        }
        .pnm-cmp-room-loc {
          margin: 4px 0 0;
          font-size: 13px;
          color: #94a3b8;
        }
        .pnm-cmp-remove {
          min-height: 44px;
          padding: 0 12px;
          border-radius: 8px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: transparent;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .pnm-cmp-metrics {
          margin: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .pnm-cmp-metric-row {
          padding-bottom: 8px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.12);
        }
        .pnm-cmp-metric-row dt {
          font-size: 12px;
          font-weight: 600;
          color: #94a3b8;
          margin-bottom: 2px;
        }
        .pnm-cmp-metric-row dd {
          margin: 0;
          font-size: 14px;
          color: #f1f5f9;
          font-weight: 500;
        }
        .pnm-cmp-actions {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }
        .pnm-cmp-primary-btn,
        .pnm-cmp-secondary-btn {
          flex: 1;
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 600;
          text-decoration: none;
          padding: 0 12px;
        }
        .pnm-cmp-primary-btn {
          background: #0284c7;
          color: #ffffff;
        }
        .pnm-cmp-secondary-btn {
          border: 1px solid rgba(56, 189, 248, 0.35);
          color: #7dd3fc;
        }
        @media (max-width: 600px) {
          .pnm-cmp-heading {
            font-size: 22px;
          }
        }
      `}</style>
    </>
  );
}
