/**
 * Persistent Multi-Week Season Points & Poker League Leaderboard
 * ============================================================================
 * Route: /league/[code]
 *
 * Fetches season standings from `GET /api/growth/clock-sync?code=<code>&include=league`,
 * displays cumulative Season Points, Wins, Podiums, Knockout Bounties, and Games
 * Played, explains the `BAR_LEAGUE_POINTS_SCALE` + `calculateLeaguePoints` formula,
 * and bridges visitors to `/table-scan/<code>`, `/tv/<code>`, and `/start/bar-league`.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import FaqSection from '../../src/components/seo/FaqSection';
import {
  BAR_LEAGUE_POINTS_SCALE,
  buildGrowthToolJsonLd,
  buildPoweredByOrganizerUrl,
  calculateLeaguePoints,
} from '../../src/lib/growth/pokerLeadEngine.mjs';

export async function getServerSideProps({ params }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'BL-SEASON';
  return {
    props: {
      initialCode: rawCode || 'BL-SEASON',
    },
  };
}

const LEAGUE_FAQS = [
  {
    question: 'How Are Season Poker League Points Calculated Each Night?',
    answer: 'Every Checked-In Player Earns 10 Participation Points Plus Top-10 Placement Points Scaled By Field Turnout (1.1x For 20+ Players, 1.25x For 36+ Players) And 5 Points Per Knockout Bounty.',
  },
  {
    question: 'How Does The Host Post Official Nightly Podium Results To This Leaderboard?',
    answer: 'When A Game Finishes, The Tournament Director Taps Save Podium And Record Season League Points Inside The Mobile Host Remote Control At The Table Check-In Page.',
  },
];

export default function LeagueSeasonLeaderboardPage({ initialCode = 'BL-SEASON' }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [leagueTitle, setLeagueTitle] = useState('Poker Season Points & Standings');
  const [standings, setStandings] = useState([]);
  const [previewEntrants, setPreviewEntrants] = useState(24);
  const [previewFinish, setPreviewFinish] = useState(1);
  const [previewBounties, setPreviewBounties] = useState(2);

  const rawQueryCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = rawQueryCode || initialCode || 'BL-SEASON';

  const loadLeaderboard = useCallback(async (codeStr) => {
    if (!codeStr) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/growth/clock-sync?code=${encodeURIComponent(codeStr)}&include=league`);
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        if (body.clock?.event_title || body.league?.title) {
          setLeagueTitle(String(body.league?.title || body.clock?.event_title));
        }
        const rawRows =
          (Array.isArray(body.standings) && body.standings) ||
          (Array.isArray(body.leagueStandings) && body.leagueStandings) ||
          (Array.isArray(body.leaderboard) && body.leaderboard) ||
          (Array.isArray(body.league?.standings) && body.league.standings) ||
          [];
        const normalized = rawRows.map((row, idx) => ({
          rank: Number(row.rank || idx + 1),
          playerName: String(
            row.displayName || row.display_name || row.playerName || row.player_name || row.name || `Player ${idx + 1}`
          ),
          seasonPoints: Number(
            row.seasonPoints ?? row.season_points ?? row.totalPoints ?? row.total_points ?? row.points ?? 0
          ),
          wins: Number(row.wins ?? row.firstPlaceCount ?? row.first_place_count ?? 0),
          podiums: Number(row.podiums ?? row.top3Count ?? row.top3_count ?? 0),
          bounties: Number(
            row.bounties ?? row.knockoutBounties ?? row.knockout_bounties ?? row.bounties_won ?? 0
          ),
          gamesPlayed: Number(row.gamesPlayed ?? row.games_played ?? row.sessions ?? 1),
        }));
        normalized.sort((a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins);
        normalized.forEach((r, idx) => {
          r.rank = idx + 1;
        });
        setStandings(normalized);
      }
    } catch {
      /* keep empty state gracefully */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard(activeCode);
  }, [activeCode, loadLeaderboard]);

  const simPoints = useMemo(
    () =>
      calculateLeaguePoints({
        finishPlace: previewFinish,
        totalEntrants: previewEntrants,
        bountiesWon: previewBounties,
      }),
    [previewFinish, previewEntrants, previewBounties]
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'league_leaderboard',
        vertical: 'bar_leagues',
        code: activeCode,
      }),
    [activeCode]
  );

  const pageDesc =
    'Official Smarter.Poker Multi-Week Season Points Leaderboard Tracking Nightly Tournament Wins, Podium Finishes, Knockout Bounties, And Attendance Points.';

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: `${leagueTitle} | Smarter.Poker League Standings`,
        description: pageDesc,
        canonicalPath: `/league/${activeCode}`,
        faqs: LEAGUE_FAQS,
      }),
    [leagueTitle, activeCode]
  );

  const leaderRow = standings[0] || null;
  const maxGamesLogged = standings.reduce((m, r) => Math.max(m, r.gamesPlayed), 0);

  return (
    <>
      <Head>
        <title>{`${leagueTitle} - Standings | Smarter.Poker`}</title>
        <meta name="description" content={pageDesc} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(16, 185, 129, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(56, 189, 248, 0.12), transparent 42%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 72px',
        }}
      >
        <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              paddingBottom: '18px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Link
              href="/start/bar-league"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '46px',
                color: '#34d399',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '14.5px',
              }}
            >
              <span>{'<- Bar & Season League Suite'}</span>
            </Link>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link
                href={`/table-scan/${encodeURIComponent(activeCode)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #10b981, #34d399)',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13.5px',
                }}
              >
                Open Mobile Seat Check-In & Clock
              </Link>

              <Link
                href={`/tv/${encodeURIComponent(activeCode)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(56, 189, 248, 0.14)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                Open 4K TV Clock Display
              </Link>
            </div>
          </header>

          {/* HERO & SUMMARY CARDS */}
          <section style={{ padding: '26px 0 20px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  color: '#34d399',
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                }}
              >
                {`LEAGUE CODE: ${activeCode}`}
              </span>
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(28px, 4.6vw, 40px)', fontWeight: 900 }}>
              {leagueTitle}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '800px' }}>
              Official Cumulative Season Standings Tracking Participation Points, Top-10 Final Table Finishes, And Knockout Bounties Across Every Scheduled Session.
            </p>
          </section>

          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '14px',
              marginBottom: '22px',
            }}
          >
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.38)',
                borderRadius: '16px',
                padding: '16px 18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                Current Points Leader
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {leaderRow ? `${leaderRow.playerName} (${leaderRow.seasonPoints} Pts)` : 'Season Open'}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '16px',
                padding: '16px 18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                Ranked League Players
              </div>
              <div style={{ fontSize: '26px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {standings.length}
              </div>
            </div>

            <div
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '16px 18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                Sessions Recorded
              </div>
              <div style={{ fontSize: '26px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                {maxGamesLogged}
              </div>
            </div>
          </section>

          {/* SEASON STANDINGS TABLE */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.32)',
              borderRadius: '20px',
              padding: '22px',
              marginBottom: '26px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '16px',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 900 }}>
                Official Season Standings Table
              </h2>

              <button
                type="button"
                onClick={() => void loadLeaderboard(activeCode)}
                style={{
                  minHeight: '40px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: '#070b14',
                  color: '#38bdf8',
                  fontWeight: 800,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                {loading ? 'Refreshing...' : 'Refresh Standings'}
              </button>
            </div>

            {loading ? (
              <div style={{ padding: '28px', textAlign: 'center', color: '#34d399', fontWeight: 800 }}>
                Loading Official League Standings...
              </div>
            ) : standings.length === 0 ? (
              <div
                style={{
                  background: '#070b14',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '14px',
                  padding: '24px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '17px', fontWeight: 900, color: '#ffffff', marginBottom: '6px' }}>
                  No Completed League Sessions Recorded Yet For {activeCode}
                </div>
                <p style={{ margin: '0 auto 16px', maxWidth: '620px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.55 }}>
                  As Soon As Your Host Saves Tonight Final Table Podium From The Mobile Host Remote Control, Player Points, Wins, Podiums, And Knockout Bounties Appear Here Automatically.
                </p>
                <Link
                  href={`/table-scan/${encodeURIComponent(activeCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    background: '#00d4ff',
                    color: '#070b14',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                  }}
                >
                  Check In At Table {activeCode}
                </Link>
              </div>
            ) : (
              <div style={{ overflowX: 'auto', borderRadius: '14px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
                  <thead>
                    <tr
                      style={{
                        background: '#070b14',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
                        color: '#94a3b8',
                        textAlign: 'left',
                      }}
                    >
                      <th style={{ padding: '12px 14px' }}>Rank</th>
                      <th style={{ padding: '12px 14px' }}>Player</th>
                      <th style={{ padding: '12px 14px' }}>Season Points</th>
                      <th style={{ padding: '12px 14px' }}>Wins</th>
                      <th style={{ padding: '12px 14px' }}>Podiums</th>
                      <th style={{ padding: '12px 14px' }}>Knockout Bounties</th>
                      <th style={{ padding: '12px 14px' }}>Games Played</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((row) => {
                      const isTop3 = row.rank <= 3;
                      return (
                        <tr
                          key={`${row.rank}-${row.playerName}`}
                          style={{
                            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                            background: row.rank === 1 ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                          }}
                        >
                          <td
                            style={{
                              padding: '12px 14px',
                              fontWeight: 900,
                              color: isTop3 ? '#34d399' : '#cbd5e1',
                            }}
                          >
                            {`#${row.rank}`}
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 800, color: '#ffffff' }}>
                            {row.playerName}
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 900, color: '#38bdf8', fontSize: '15px' }}>
                            {`${row.seasonPoints.toLocaleString()} Pts`}
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: '#e2e8f0' }}>{row.wins}</td>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: '#e2e8f0' }}>{row.podiums}</td>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: '#34d399' }}>{row.bounties}</td>
                          <td style={{ padding: '12px 14px', color: '#94a3b8' }}>{row.gamesPlayed}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* POINTS FORMULA EXPLAINER & INTERACTIVE POINTS SIMULATOR */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '20px',
              padding: '22px',
              marginBottom: '26px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '20px',
            }}
          >
            <div>
              <h2 style={{ margin: '0 0 10px', fontSize: '19px', fontWeight: 900 }}>
                Season Points Formula Explainer
              </h2>
              <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.55 }}>
                Smarter.Poker League Standings Combine Consistent Attendance With Deep Final Table Runs And Knockout Action:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px', marginBottom: '12px' }}>
                {BAR_LEAGUE_POINTS_SCALE.map((pts, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '10px',
                      padding: '8px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>{`#${idx + 1}`}</div>
                    <div style={{ fontSize: '14px', color: '#38bdf8', fontWeight: 900 }}>{`+${pts}`}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '12.5px', color: '#94a3b8', lineHeight: 1.5 }}>
                Plus +10 Participation Points Every Session, +5 Points Per Knockout Bounty, And Field Multiplier Bonuses (1.1x At 20+ Entrants, 1.25x At 36+ Entrants).
              </div>
            </div>

            <div
              style={{
                background: '#070b14',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '16px',
                padding: '18px',
                display: 'grid',
                gap: '12px',
              }}
            >
              <div style={{ fontSize: '13px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
                Check Nightly Points Earned
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label htmlFor="lg-place" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    Finish Place
                  </label>
                  <input
                    id="lg-place"
                    type="number"
                    min="1"
                    max="100"
                    value={previewFinish}
                    onChange={(e) => setPreviewFinish(Math.max(1, Number(e.target.value) || 1))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#111827',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '15px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="lg-entrants" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    Total Entrants
                  </label>
                  <input
                    id="lg-entrants"
                    type="number"
                    min="2"
                    max="500"
                    value={previewEntrants}
                    onChange={(e) => setPreviewEntrants(Math.max(2, Number(e.target.value) || 18))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#111827',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '15px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="lg-kos" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    KO Bounties
                  </label>
                  <input
                    id="lg-kos"
                    type="number"
                    min="0"
                    max="50"
                    value={previewBounties}
                    onChange={(e) => setPreviewBounties(Math.max(0, Number(e.target.value) || 0))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#111827',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '15px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: '10px',
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <span style={{ fontSize: '13px', color: '#cbd5e1', fontWeight: 700 }}>
                  {`${simPoints.participationPoints} Base + ${simPoints.placementPoints} Finish + ${simPoints.bountyPoints} KO`}
                </span>
                <span style={{ fontSize: '22px', fontWeight: 900, color: '#34d399' }}>
                  {`${simPoints.totalPoints} Pts`}
                </span>
              </div>
            </div>
          </section>

          <FaqSection faqs={LEAGUE_FAQS} />

          {/* POWERED BY SMARTER.POKER VIRAL ORGANIZER CTA */}
          <footer
            style={{
              marginTop: '30px',
              background: '#111827',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '18px',
              padding: '22px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '16px', fontWeight: 900, color: '#ffffff' }}>
                Powered By Smarter.Poker - Launch A Free Poker League
              </div>
              <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '3px' }}>
                Run Multi-Week Pub, Home, Campus, Or Club Leagues With 4K TV Blind Clocks And Automatic Standings.
              </div>
            </div>

            <a
              href={poweredByHref}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 20px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #10b981, #34d399)',
                color: '#070b14',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
              }}
            >
              Launch Your Free League Now
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
