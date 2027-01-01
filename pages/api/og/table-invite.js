/**
 * Dynamic OpenGraph Group-Chat Live Seat-Counter Card (1200x630)
 * GET /api/og/table-invite?code=HG-88K9P2&title=Thursday+Holdem+Crew&taken=6&max=9
 *
 * House style: #SMARTERDESIGN (0px corners, navy/cyan/emerald hardware, zero
 * banned gold hexes, zero em/en dashes). Every JSX <div> MUST have display:'flex'
 * for Satori compatibility.
 */
import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

function cleanCardText(raw, fallback = '', maxLen = 76) {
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

function cleanBoundedInt(raw, min, max, fallback) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function buildTableInviteModel(searchParams) {
  const get = (k) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(k);
    const v = searchParams[k];
    return Array.isArray(v) ? v[0] : (v ?? null);
  };

  const isLeague = cleanCardText(get('mode'), '', 20).toLowerCase() === 'league';
  const mode = isLeague ? 'league' : 'invite';
  const code = cleanCardText(get('code'), isLeague ? 'BL-SEASON' : 'HG-DEMO01', 20).toUpperCase();
  const title = cleanCardText(
    get('title'),
    isLeague ? 'Season Poker League Standings' : 'Live Poker Night Seat Check-In',
    72
  );

  if (isLeague) {
    const players = cleanBoundedInt(get('players') ?? get('taken'), 1, 5000, 28);
    const leader = cleanCardText(get('leader') || get('first'), 'Season Points Leader', 40);
    const season = cleanCardText(get('season'), 'Active Season', 32);
    return {
      mode,
      isLeague: true,
      code,
      title,
      taken: players,
      maxSeats: players,
      seatsLeft: 0,
      headerBadge: 'SEASON LEAGUE STANDINGS',
      counterHeadline: `${season} | ${players} Ranked Players | #1 Leader: ${leader}`,
      meterSlots: 10,
      filledSlots: 10,
      pill: 'SEASON RANKINGS',
      pillAccent: '#38bdf8',
      metric1Label: 'LEAGUE CODE',
      metric1Value: code,
      metric2Label: 'RANKED PLAYERS',
      metric2Value: String(players),
      metric3Label: 'POINTS SCALE',
      metric3Value: '100 / 80 / 68 + KO',
      domain: `Smarter.Poker/League/${code}`,
    };
  }

  const maxSeats = cleanBoundedInt(get('max'), 2, 2000, 9);
  const taken = Math.min(maxSeats, cleanBoundedInt(get('taken'), 0, maxSeats, 6));
  const seatsLeft = Math.max(0, maxSeats - taken);

  const counterHeadline =
    seatsLeft > 0
      ? `${taken} Of ${maxSeats} Seats Claimed - ${seatsLeft} ${seatsLeft === 1 ? 'Seat' : 'Seats'} Left + Waitlist`
      : `${maxSeats} Of ${maxSeats} Seats Claimed - Table Full (Instant Backup Waitlist Open)`;

  const meterSlots = Math.min(12, Math.max(2, maxSeats));
  const filledSlots = Math.round((taken / maxSeats) * meterSlots);

  return {
    mode,
    isLeague: false,
    code,
    title,
    taken,
    maxSeats,
    seatsLeft,
    headerBadge: 'LIVE SEAT RSVP & POCKET CLOCK',
    counterHeadline,
    meterSlots,
    filledSlots,
    pill: seatsLeft > 0 ? `${seatsLeft} SEATS OPEN` : 'WAITLIST ACTIVE',
    pillAccent: seatsLeft > 0 ? '#f4f8ff' : '#38bdf8',
    metric1Label: 'TABLE CODE',
    metric1Value: code,
    metric2Label: 'SEATS CLAIMED',
    metric2Value: `${taken} / ${maxSeats}`,
    metric3Label: 'SYNCED TIMER',
    metric3Value: 'POCKET BLIND CLOCK',
    domain: `Smarter.Poker/Table-Scan/${code}`,
  };
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const model = buildTableInviteModel(searchParams);
    const slotIndexes = Array.from({ length: model.meterSlots }, (_, i) => i);

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #060d1a 0%, #0b1629 52%, #040914 100%)',
            fontFamily: 'sans-serif',
            padding: '50px 60px',
            position: 'relative',
            border: '2px solid #2b4663',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: 6,
              background: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 55%, #0284c7 100%)',
              display: 'flex',
            }}
          />

          {/* Top Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  display: 'flex',
                  fontSize: 26,
                  fontWeight: 900,
                  color: '#F2F7FF',
                  letterSpacing: 2,
                }}
              >
                SMARTER.POKER
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#38bdf8',
                  marginLeft: 16,
                  padding: '6px 12px',
                  borderRadius: 0,
                  background: 'rgba(56,189,248,0.12)',
                  border: '1px solid #1d4ed8',
                  letterSpacing: 1.2,
                  textTransform: 'uppercase',
                }}
              >
                {model.headerBadge}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 16px',
                borderRadius: 0,
                background: 'rgba(56,189,248,0.14)',
                border: '1px solid #38bdf8',
                color: model.pillAccent,
                fontSize: 14,
                fontWeight: 800,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              {model.pill}
            </div>
          </div>

          {/* Center Title + Seat Counter + Visual Seat Blocks */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              marginTop: 10,
              marginBottom: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: model.title.length > 44 ? 44 : 52,
                fontWeight: 900,
                color: '#F2F7FF',
                lineHeight: 1.12,
                letterSpacing: -0.6,
                maxWidth: 1040,
              }}
            >
              {model.title}
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 26,
                fontWeight: 800,
                color: '#38bdf8',
                marginTop: 16,
              }}
            >
              {model.counterHeadline}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                marginTop: 24,
                width: '100%',
              }}
            >
              {slotIndexes.map((idx) => {
                const isClaimed = idx < model.filledSlots;
                return (
                  <div
                    key={`seat-${idx}`}
                    style={{
                      display: 'flex',
                      flex: 1,
                      height: 22,
                      marginRight: idx < slotIndexes.length - 1 ? 8 : 0,
                      borderRadius: 0,
                      background: isClaimed ? '#38bdf8' : '#102038',
                      border: isClaimed ? '1px solid #38bdf8' : '1px solid #1d4ed8',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Bottom Metrics */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              width: '100%',
              paddingTop: 22,
              borderTop: '1px solid #2b4663',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'stretch' }}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  marginRight: 14,
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #1d4ed8',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    letterSpacing: 1.1,
                    textTransform: 'uppercase',
                  }}
                >
                  {model.metric1Label}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 23,
                    fontWeight: 900,
                    color: '#38bdf8',
                    marginTop: 5,
                  }}
                >
                  {model.metric1Value}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  marginRight: 14,
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #1d4ed8',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    letterSpacing: 1.1,
                    textTransform: 'uppercase',
                  }}
                >
                  {model.metric2Label}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 23,
                    fontWeight: 900,
                    color: '#38bdf8',
                    marginTop: 5,
                  }}
                >
                  {model.metric2Value}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #1d4ed8',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    letterSpacing: 1.1,
                    textTransform: 'uppercase',
                  }}
                >
                  {model.metric3Label}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 23,
                    fontWeight: 900,
                    color: '#cbd5e1',
                    marginTop: 5,
                  }}
                >
                  {model.metric3Value}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 18,
                fontWeight: 800,
                color: '#E6EDF3',
                letterSpacing: 0.5,
                paddingBottom: 6,
              }}
            >
              {model.domain}
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=120, stale-while-revalidate=600',
        },
      }
    );
  } catch {
    return new Response('Failed to generate table invite social card', { status: 500 });
  }
}
