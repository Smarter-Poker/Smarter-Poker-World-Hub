import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { buildPoweredByOrganizerUrl } from '../../../lib/growth/pokerLeadEngine.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;

function normalizeRows(rawRows) {
  if (!Array.isArray(rawRows)) return [];
  const list = rawRows.map((row, idx) => ({
    rank: Number(row?.rank || idx + 1),
    playerName: String(
      row?.displayName ||
        row?.display_name ||
        row?.playerName ||
        row?.player_name ||
        row?.name ||
        `Player ${idx + 1}`
    ),
    seasonPoints: Number(
      row?.seasonPoints ?? row?.season_points ?? row?.totalPoints ?? row?.total_points ?? 0
    ),
    wins: Number(row?.wins ?? row?.wins_count ?? 0),
    podiums: Number(row?.podiums ?? row?.podiums_count ?? 0),
    bounties: Number(row?.bounties ?? row?.bounties_won ?? 0),
    gamesPlayed: Number(row?.gamesPlayed ?? row?.games_played ?? 1),
  }));
  list.sort((a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins);
  list.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return list.slice(0, 20);
}

export default function EmbedLeagueStandingsClient({ initialCode = 'BL-SEASON' }) {
  const router = useRouter();
  const [activeCode, setActiveCode] = useState(initialCode || 'BL-SEASON');
  const [codeInput, setCodeInput] = useState(initialCode || 'BL-SEASON');
  const [leagueTitle, setLeagueTitle] = useState('Smarter.Poker Season League Standings');
  const [standings, setStandings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [embedDrawerOpen, setEmbedDrawerOpen] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const qCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
    if (CODE_RE.test(qCode)) {
      setActiveCode(qCode);
      setCodeInput(qCode);
    }
  }, [router.isReady, router.query.code]);

  const loadStandings = useCallback(async (codeStr) => {
    const clean = String(codeStr || '').trim().toUpperCase();
    if (!CODE_RE.test(clean)) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/growth/clock-sync?code=${encodeURIComponent(clean)}&include=league`);
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        if (body.eventTitle || body.clock?.event_title) {
          setLeagueTitle(String(body.eventTitle || body.clock?.event_title));
        }
        const rawRows =
          (Array.isArray(body.standings) && body.standings) ||
          (Array.isArray(body.leagueStandings) && body.leagueStandings) ||
          [];
        setStandings(normalizeRows(rawRows));
      } else {
        setStandings([]);
      }
    } catch {
      setStandings([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStandings(activeCode);
  }, [activeCode, loadStandings]);

  const handleApplyCode = (e) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!CODE_RE.test(clean)) return;
    setActiveCode(clean);
  };

  const embedSnippet = useMemo(
    () =>
      `<iframe src="https://smarter.poker/embed/league-standings?code=${encodeURIComponent(activeCode)}" title="Smarter.Poker Live League Standings" width="100%" height="580" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`,
    [activeCode]
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'embed_league_standings',
        vertical: 'bar_leagues',
        code: activeCode,
      }),
    [activeCode]
  );

  const handleCopyEmbed = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(embedSnippet)
        .then(() => {
          setCopiedEmbed(true);
          window.setTimeout(() => setCopiedEmbed(false), 2500);
        })
        .catch(() => {});
    }
  };

  const leaderRow = standings[0] || null;
  const sessionsRecorded = standings.reduce((m, r) => Math.max(m, r.gamesPlayed), 0);

  return (
    <div
      style={{
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        background: '#060d1a',
        color: '#f8fafc',
        padding: '16px',
        minHeight: '100vh',
        boxSizing: 'border-box',
        display: 'grid',
        gap: '14px',
        alignContent: 'start',
      }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          paddingBottom: '12px',
          borderBottom: '1px solid rgba(56, 189, 248, 0.28)',
        }}
      >
        <div>
          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            {`Zero-Cookie Live Season Leaderboard · ${activeCode}`}
          </div>
          <h1 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
            {leagueTitle}
          </h1>
        </div>

        <form onSubmit={handleApplyCode} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && codeInput) {
                e.preventDefault();
                setCodeInput('');
              }
            }}
            placeholder="Search League Code (BL-SEASON)"
            aria-label="Search League Code"
            style={{
              minHeight: '40px',
              width: '175px',
              borderRadius: '10px',
              border: '1px solid rgba(148, 184, 224, 0.32)',
              background: '#081121',
              color: '#f8fafc',
              padding: '0 12px',
              fontSize: '16px',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="submit"
            style={{
              minHeight: '40px',
              padding: '0 14px',
              borderRadius: '10px',
              border: 'none',
              background: '#1d4ed8',
              color: '#f8fafc',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            {loading ? 'Loading...' : 'Load / Refresh'}
          </button>
        </form>
      </header>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '10px',
        }}
      >
        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(16, 185, 129, 0.38)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#10b981', textTransform: 'uppercase' }}>
            Points Leader
          </div>
          <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {leaderRow ? `${leaderRow.playerName} (${leaderRow.seasonPoints} Pts)` : 'Season Open'}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Ranked Players
          </div>
          <div style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {standings.length}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.24)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
            Sessions Recorded
          </div>
          <div style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {sessionsRecorded}
          </div>
        </div>
      </section>

      <section
        style={{
          background: '#081121',
          border: '1px solid rgba(148, 184, 224, 0.26)',
          borderRadius: '14px',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#38bdf8', fontWeight: 800, fontSize: '13.5px' }}>
            Loading Top-20 League Standings...
          </div>
        ) : standings.length === 0 ? (
          <div style={{ padding: '22px', textAlign: 'center', color: '#cbd5e1', fontSize: '13.5px', lineHeight: 1.5 }}>
            {`No Completed League Sessions Recorded Yet For ${activeCode}. Results Appear Automatically As Soon As The Tournament Director Records Final Table Podiums.`}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
              <thead>
                <tr
                  style={{
                    background: '#0c192e',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
                    color: '#cbd5e1',
                    textAlign: 'left',
                  }}
                >
                  <th style={{ padding: '10px 12px' }}>Rank</th>
                  <th style={{ padding: '10px 12px' }}>Player</th>
                  <th style={{ padding: '10px 12px' }}>Points</th>
                  <th style={{ padding: '10px 12px' }}>Wins</th>
                  <th style={{ padding: '10px 12px' }}>Podiums</th>
                  <th style={{ padding: '10px 12px' }}>Bounties</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row) => (
                  <tr
                    key={`${row.rank}-${row.playerName}`}
                    style={{
                      borderBottom: '1px solid rgba(148, 184, 224, 0.12)',
                      background: row.rank === 1 ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '9px 12px', fontWeight: 900, color: row.rank <= 3 ? '#10b981' : '#cbd5e1' }}>
                      {`#${row.rank}`}
                    </td>
                    <td style={{ padding: '9px 12px', fontWeight: 800, color: '#f8fafc' }}>{row.playerName}</td>
                    <td style={{ padding: '9px 12px', fontWeight: 900, color: '#38bdf8' }}>
                      {row.seasonPoints.toLocaleString()}
                    </td>
                    <td style={{ padding: '9px 12px', color: '#f8fafc' }}>{row.wins}</td>
                    <td style={{ padding: '9px 12px', color: '#f8fafc' }}>{row.podiums}</td>
                    <td style={{ padding: '9px 12px', color: '#10b981', fontWeight: 700 }}>{row.bounties}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {embedDrawerOpen ? (
        <section
          style={{
            background: '#0c192e',
            border: '1px solid rgba(56, 189, 248, 0.36)',
            borderRadius: '12px',
            padding: '12px',
            display: 'grid',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8' }}>
              Copy Iframe Embed Snippet For Any Website
            </span>
            <button
              type="button"
              onClick={handleCopyEmbed}
              style={{
                minHeight: '36px',
                padding: '0 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              {copiedEmbed ? 'Copied Snippet' : 'Copy Iframe Code'}
            </button>
          </div>
          <pre
            style={{
              margin: 0,
              padding: '10px',
              borderRadius: '8px',
              background: '#060d1a',
              color: '#cbd5e1',
              fontSize: '12px',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {embedSnippet}
          </pre>
        </section>
      ) : null}

      <footer
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          paddingTop: '10px',
          borderTop: '1px solid rgba(148, 184, 224, 0.2)',
          fontSize: '12.5px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setEmbedDrawerOpen((v) => !v)}
            style={{
              minHeight: '38px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: '#081121',
              color: '#38bdf8',
              fontWeight: 800,
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            {embedDrawerOpen ? 'Hide Embed Snippet' : 'Embed Snippet'}
          </button>

          <a
            href={`https://smarter.poker/league/${encodeURIComponent(activeCode)}`}
            target="_blank"
            rel="noopener"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '38px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#081121',
              color: '#cbd5e1',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '12.5px',
            }}
          >
            Open Full Standings
          </a>
        </div>

        <a
          href={poweredByHref}
          target="_blank"
          rel="noopener"
          style={{ color: '#10b981', fontWeight: 800, textDecoration: 'none' }}
        >
          Powered By Smarter.Poker - Run Your Own No-Cost Poker League
        </a>
      </footer>
    </div>
  );
}
