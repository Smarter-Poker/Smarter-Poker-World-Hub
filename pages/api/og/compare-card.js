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
  const { searchParams } = new URL(req.url);
  const rawNames = clean(searchParams.get('names') || '', 160);
  const names = rawNames
    ? rawNames.split('|').map((s) => clean(s, 34)).filter(Boolean).slice(0, 4)
    : ['Bellagio Poker Room', 'ARIA Poker Room'];
  const rawMeta = clean(searchParams.get('meta') || '', 160);
  const metaList = rawMeta ? rawMeta.split('|').map((s) => clean(s, 36)) : [];
  const headline = names.length >= 2 ? `${names[0]} Vs ${names[1]}` : names[0] || 'Compare Poker Rooms';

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
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#38bdf8', letterSpacing: '0.08em' }}>
            SMARTER.POKER SIDE BY SIDE COMPARE
          </div>
          <div style={{ display: 'flex', fontSize: 48, fontWeight: 800, color: '#ffffff', marginTop: 10 }}>
            {headline}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 24 }}>
          {names.slice(0, 3).map((name, idx) => (
            <div
              key={`${name}-${idx}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '26px 28px',
                borderRadius: 18,
                background: 'rgba(15, 23, 42, 0.88)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
              }}
            >
              <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, color: '#7dd3fc' }}>
                Room {idx + 1}
              </div>
              <div style={{ display: 'flex', fontSize: 30, fontWeight: 800, color: '#ffffff', marginTop: 8 }}>
                {name}
              </div>
              <div style={{ display: 'flex', fontSize: 20, color: '#cbd5e1', marginTop: 10 }}>
                {metaList[idx] || 'Live Cash, Tournaments & Fee Model'}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontSize: 22, color: '#cbd5e1' }}>
            Compare Cash Tables, Daily Tournaments, Hours &amp; Rake Models
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#7dd3fc' }}>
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
}
