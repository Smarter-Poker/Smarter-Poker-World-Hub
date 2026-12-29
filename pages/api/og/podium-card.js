/**
 * Dynamic OpenGraph 9:16 Story & Group-Chat Winner Podium Brag Card (1080x1920)
 * GET /api/og/podium-card?title=Thursday+Holdem+League&first=Mike+R&second=Sarah+C&third=Carlos+V&players=18&code=HG-88K9P2
 *
 * House style: #SMARTERDESIGN (0px corners, navy/cyan/emerald hardware, zero
 * banned gold hexes, zero em/en dashes). Every JSX <div> MUST have display:'flex'
 * for Satori compatibility.
 */
import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

function cleanCardText(raw, fallback = '', maxLen = 64) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, '-')
    .replace(/[^\u0020-\u007E\u00A0-\u017F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function cleanPlayersInt(raw, fallback = 9) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(10000, n));
}

export function buildPodiumCardModel(searchParams) {
  const get = (k) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(k);
    const v = searchParams[k];
    return Array.isArray(v) ? v[0] : (v ?? null);
  };

  const isLeague = cleanCardText(get('mode'), '', 20).toLowerCase() === 'league';
  const mode = isLeague ? 'league' : 'podium';
  const title = cleanCardText(
    get('title'),
    isLeague ? 'Season Poker League Standings' : 'Poker Night Official Results',
    64
  );
  const first = cleanCardText(get('first') || get('leader'), isLeague ? 'Season Points Leader' : 'Champion', 44);
  const second = cleanCardText(get('second'), isLeague ? '2nd In Season Points' : 'Runner-Up', 44);
  const third = cleanCardText(get('third'), isLeague ? '3rd In Season Points' : 'Third Place', 44);
  const players = cleanPlayersInt(get('players'), isLeague ? 28 : 9);
  const code = cleanCardText(get('code'), isLeague ? 'BL-SEASON' : 'HG-LIVE01', 20).toUpperCase();
  const season = cleanCardText(get('season'), 'Active Season', 32);

  return {
    mode,
    isLeague,
    title,
    first,
    second,
    third,
    players,
    code,
    season,
    badgeLabel: isLeague ? 'SEASON STANDINGS' : 'OFFICIAL PODIUM',
    subHeadline: isLeague
      ? `${players} Ranked Players | ${season} Points Leaderboard`
      : `${players} Entrants | Verified Tournament Clock Finish`,
    firstLabel: isLeague ? '1ST IN SEASON POINTS' : '1ST PLACE CHAMPION',
    firstPill: isLeague ? '#1 LEADER' : '#1 WINNER',
    secondLabel: isLeague ? '2ND IN SEASON POINTS' : '2ND PLACE RUNNER-UP',
    thirdLabel: isLeague ? '3RD IN SEASON POINTS' : '3RD PLACE PODIUM',
    hostedLine: isLeague
      ? `Smarter.Poker/League/${code} - League Code: ${code}`
      : `Hosted On Smarter.Poker - Table Code: ${code}`,
  };
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const model = buildPodiumCardModel(searchParams);

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(165deg, #050b16 0%, #0b1830 50%, #040914 100%)',
            fontFamily: 'sans-serif',
            padding: '88px 76px',
            position: 'relative',
            border: '3px solid #2b4663',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: 10,
              background: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 52%, #34d399 100%)',
              display: 'flex',
            }}
          />

          {/* Top Brand Header */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  fontSize: 38,
                  fontWeight: 900,
                  color: '#F2F7FF',
                  letterSpacing: 3,
                }}
              >
                SMARTER.POKER
              </div>
              <div
                style={{
                  display: 'flex',
                  padding: '10px 20px',
                  borderRadius: 0,
                  background: 'rgba(16,185,129,0.16)',
                  border: '2px solid #10b981',
                  color: '#10b981',
                  fontSize: 20,
                  fontWeight: 800,
                  letterSpacing: 1.5,
                  textTransform: 'uppercase',
                }}
              >
                {model.badgeLabel}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: model.title.length > 36 ? 58 : 68,
                fontWeight: 900,
                color: '#F2F7FF',
                lineHeight: 1.12,
                marginTop: 52,
              }}
            >
              {model.title}
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 28,
                fontWeight: 700,
                color: '#38bdf8',
                marginTop: 18,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              {model.subHeadline}
            </div>
          </div>

          {/* Center Podium Stack */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              marginTop: 32,
              marginBottom: 32,
            }}
          >
            {/* 1st Place */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                padding: '44px 48px',
                background: 'linear-gradient(135deg, #0f2642 0%, #0b1a2e 100%)',
                border: '3px solid #10b981',
                borderRadius: 0,
                marginBottom: 28,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: '100%',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 22,
                    fontWeight: 900,
                    color: '#10b981',
                    letterSpacing: 2,
                    textTransform: 'uppercase',
                  }}
                >
                  {model.firstLabel}
                </div>
                <div
                  style={{
                    display: 'flex',
                    padding: '6px 16px',
                    background: 'rgba(16,185,129,0.16)',
                    border: '1px solid #10b981',
                    color: '#10b981',
                    fontSize: 18,
                    fontWeight: 800,
                  }}
                >
                  {model.firstPill}
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 64,
                  fontWeight: 900,
                  color: '#FFFFFF',
                  marginTop: 14,
                }}
              >
                {model.first}
              </div>
            </div>

            {/* 2nd Place */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                padding: '36px 44px',
                background: '#0d192b',
                border: '2px solid #38bdf8',
                borderRadius: 0,
                marginBottom: 24,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  fontSize: 20,
                  fontWeight: 800,
                  color: '#38bdf8',
                  letterSpacing: 1.8,
                  textTransform: 'uppercase',
                }}
              >
                {model.secondLabel}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 48,
                  fontWeight: 800,
                  color: '#F2F7FF',
                  marginTop: 10,
                }}
              >
                {model.second}
              </div>
            </div>

            {/* 3rd Place */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                padding: '34px 44px',
                background: '#0a1424',
                border: '2px solid #1d4ed8',
                borderRadius: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  fontSize: 20,
                  fontWeight: 800,
                  color: '#38bdf8',
                  letterSpacing: 1.8,
                  textTransform: 'uppercase',
                }}
              >
                {model.thirdLabel}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 44,
                  fontWeight: 800,
                  color: '#cbd5e1',
                  marginTop: 10,
                }}
              >
                {model.third}
              </div>
            </div>
          </div>

          {/* Bottom Attribution Footer */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              paddingTop: 36,
              borderTop: '2px solid #2b4663',
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: 28,
                fontWeight: 800,
                color: '#F2F7FF',
              }}
            >
              {model.hostedLine}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: 22,
                fontWeight: 600,
                color: '#86DAFF',
                marginTop: 12,
              }}
            >
              Run Free TV Blind Clocks, QR Seat Check-Ins & Charity Nights At Smarter.Poker/Start
            </div>
          </div>
        </div>
      ),
      {
        width: 1080,
        height: 1920,
        headers: {
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        },
      }
    );
  } catch {
    return new Response('Failed to generate podium winner brag card', { status: 500 });
  }
}
