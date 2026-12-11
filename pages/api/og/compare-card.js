import { ImageResponse } from '@vercel/og';

export const config = {
  runtime: 'edge',
};

function clean(raw, maxLen = 40) {
  return String(raw || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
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
    const rawNames = clean(searchParams.get('names') || '', 160);
    const rawMeta = clean(searchParams.get('meta') || '', 160);
    const rawNameParts = rawNames ? rawNames.split('|') : [];
    const rawMetaParts = rawMeta ? rawMeta.split('|') : [];

    // Keep names and meta aligned by original slot index before filtering empties
    const paired = [];
    for (let i = 0; i < rawNameParts.length && paired.length < 3; i += 1) {
      const name = clean(rawNameParts[i], 30);
      if (!name) continue;
      paired.push({
        name,
        meta: clean(rawMetaParts[i] || '', 34) || 'Live Cash, Tournaments & Fee Model',
      });
    }

    const cards = paired.length > 0
      ? paired
      : [
          { name: 'Bellagio Poker Room', meta: 'Las Vegas, NV' },
          { name: 'ARIA Poker Room', meta: 'Las Vegas, NV' },
        ];

    const rawHeadline = cards.length >= 2
      ? `${cards[0].name} Vs ${cards[1].name}`
      : cards[0].name;
    const headline = rawHeadline.length > 52 ? `${rawHeadline.slice(0, 49)}...` : rawHeadline;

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
            background: 'linear-gradient(135deg, #070d19 0%, #0f172a 58%, #0c4a6e 100%)',
            color: '#f8fafc',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#38bdf8', letterSpacing: '0.08em' }}>
              SMARTER.POKER SIDE BY SIDE COMPARE
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: 44,
                fontWeight: 800,
                color: '#ffffff',
                marginTop: 10,
                maxHeight: 112,
                overflow: 'hidden',
                wordBreak: 'break-word',
              }}
            >
              {headline}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 24 }}>
            {cards.map((card, idx) => (
              <div
                key={`${card.name}-${idx}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  padding: '26px 28px',
                  borderRadius: 18,
                  background: 'rgba(15, 23, 42, 0.88)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                }}
              >
                <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, color: '#7dd3fc' }}>
                  Room {idx + 1}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 28,
                    fontWeight: 800,
                    color: '#ffffff',
                    marginTop: 8,
                    maxHeight: 74,
                    overflow: 'hidden',
                    wordBreak: 'break-word',
                  }}
                >
                  {card.name}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 20,
                    color: '#cbd5e1',
                    marginTop: 10,
                    overflow: 'hidden',
                    wordBreak: 'break-word',
                  }}
                >
                  {card.meta}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', fontSize: 22, color: '#cbd5e1' }}>
              Compare Cash Tables, Daily Tournaments, Hours &amp; Rake Models
            </div>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#7dd3fc', flexShrink: 0 }}>
              Smarter.Poker Room Compare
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
    return new Response('Failed to generate compare card', {
      status: 500,
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
