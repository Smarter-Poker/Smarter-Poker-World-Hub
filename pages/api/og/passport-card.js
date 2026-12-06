import { ImageResponse } from '@vercel/og';

export const config = {
  runtime: 'edge',
};

function cleanText(raw, maxLen = 64) {
  return String(raw || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function clampInt(raw, min, max, fallback) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return fallback;
  const n = Number(s);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export default function handler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: {
        Allow: 'GET, HEAD',
        'Cache-Control': 'private, no-store',
      },
    });
  }

  try {
    const { searchParams } = new URL(req.url);
    const rooms = clampInt(searchParams.get('rooms'), 0, 999, 1);
    const states = clampInt(searchParams.get('states'), 0, 60, 1);
    const totalBadges = clampInt(searchParams.get('totalBadges'), 1, 20, 5);
    const badges = clampInt(searchParams.get('badges'), 0, totalBadges, Math.min(1, totalBadges));
    const player = cleanText(searchParams.get('player') || '', 36) || 'Poker Traveler';
    const rawStates = cleanText(searchParams.get('statesList') || '', 80);
    const stateChips = rawStates
      ? Array.from(
          new Set(
            rawStates
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter((s) => /^[A-Z]{2}$/.test(s)),
          ),
        ).slice(0, 10)
      : [];

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '54px 64px',
            background: 'linear-gradient(135deg, #070d19 0%, #0f172a 55%, #0c4a6e 100%)',
            color: '#f8fafc',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#38bdf8', letterSpacing: '0.08em' }}>
                SMARTER.POKER ROOM PASSPORT
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 48,
                  fontWeight: 800,
                  color: '#ffffff',
                  marginTop: 8,
                  maxHeight: 64,
                  overflow: 'hidden',
                  wordBreak: 'break-word',
                }}
              >
                {player}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0,
                padding: '14px 26px',
                borderRadius: 999,
                background: 'rgba(3, 105, 161, 0.35)',
                border: '2px solid #38bdf8',
                fontSize: 24,
                fontWeight: 700,
                color: '#e0f2fe',
              }}
            >
              {badges}/{totalBadges} Badges Earned
            </div>
          </div>

          <div style={{ display: 'flex', gap: 28 }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '28px 32px',
                borderRadius: 20,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
              }}
            >
              <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, color: '#38bdf8' }}>{rooms}</div>
              <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, color: '#cbd5e1', marginTop: 4 }}>
                {rooms === 1 ? 'Poker Room Visited' : 'Poker Rooms Visited'}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '28px 32px',
                borderRadius: 20,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
              }}
            >
              <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, color: '#34d399' }}>{states}</div>
              <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, color: '#cbd5e1', marginTop: 4 }}>
                {states === 1 ? 'State Played' : 'States Played'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
              {stateChips.length > 0 ? (
                stateChips.map((st) => (
                  <div
                    key={st}
                    style={{
                      display: 'flex',
                      padding: '8px 16px',
                      borderRadius: 999,
                      background: 'rgba(30, 41, 59, 0.9)',
                      border: '1px solid rgba(148, 163, 184, 0.35)',
                      fontSize: 20,
                      fontWeight: 700,
                      color: '#e2e8f0',
                    }}
                  >
                    {st}
                  </div>
                ))
              ) : (
                <div style={{ display: 'flex', fontSize: 22, color: '#94a3b8' }}>
                  Track Live US Poker Rooms Across Every State
                </div>
              )}
            </div>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#7dd3fc', flexShrink: 0 }}>
              Smarter.Poker Live Poker Rooms
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=3600',
        },
      },
    );
  } catch {
    return new Response('Failed to generate passport card', {
      status: 500,
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
