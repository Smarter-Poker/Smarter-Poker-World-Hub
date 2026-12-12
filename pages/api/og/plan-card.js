import { ImageResponse } from '@vercel/og';

export const config = {
  runtime: 'edge',
};

function clean(raw, maxLen = 64) {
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
    const title = clean(searchParams.get('title') || '', 60) || "Tonight's Poker Plan";
    const venue = clean(searchParams.get('venue') || '', 48) || 'Live US Poker Room';
    const time = clean(searchParams.get('time') || '', 28) || 'Check Floor Schedule';
    const buyin = clean(searchParams.get('buyin') || '', 24);
    const gtd = clean(searchParams.get('gtd') || '', 28);
    const city = clean(searchParams.get('city') || '', 36);
    const format = clean(searchParams.get('format') || '', 16).toLowerCase();
    const isMobileLock = format === 'mobile';
    const eventsParam = String(searchParams.get('events') || '')
      .slice(0, 600)
      .split('|')
      .slice(0, 12)
      .map((s) => clean(s, 54))
      .filter(Boolean)
      .slice(0, isMobileLock ? 6 : 4);

    const pills = [
      time ? `Start: ${time}` : null,
      buyin ? `Buy-In: ${buyin}` : null,
      gtd ? `${gtd} GTD` : null,
    ].filter(Boolean);

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: isMobileLock ? '120px 64px 96px' : '54px 64px',
            background: 'linear-gradient(135deg, #070d19 0%, #0f172a 58%, #064e3b 100%)',
            color: '#f8fafc',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#34d399', letterSpacing: '0.08em' }}>
              SMARTER.POKER TONIGHT&apos;S PLAN
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: 48,
                fontWeight: 800,
                color: '#ffffff',
                marginTop: 12,
                maxHeight: 124,
                overflow: 'hidden',
                wordBreak: 'break-word',
              }}
            >
              {title}
            </div>
            <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, color: '#7dd3fc', marginTop: 12 }}>
              {venue}{city ? ` · ${city}` : ''}
            </div>
          </div>

          {eventsParam.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {eventsParam.map((ev, idx) => (
                <div
                  key={`${ev}-${idx}`}
                  style={{
                    display: 'flex',
                    padding: '10px 18px',
                    borderRadius: 10,
                    background: 'rgba(15, 23, 42, 0.88)',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    fontSize: 22,
                    fontWeight: 600,
                    color: '#e2e8f0',
                  }}
                >
                  {`${idx + 1}. ${ev}`}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              {pills.map((p, idx) => (
                <div
                  key={`${p}-${idx}`}
                  style={{
                    display: 'flex',
                    padding: '16px 26px',
                    borderRadius: 14,
                    background: 'rgba(15, 23, 42, 0.88)',
                    border: '2px solid rgba(52, 211, 153, 0.45)',
                    fontSize: 26,
                    fontWeight: 700,
                    color: '#ffffff',
                  }}
                >
                  {p}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', fontSize: 22, color: '#cbd5e1' }}>
              Live Schedules, Late-Reg Windows &amp; Cash Tables
            </div>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#34d399', flexShrink: 0 }}>
              Smarter.Poker Near Me
            </div>
          </div>
        </div>
      ),
      {
        width: isMobileLock ? 1080 : 1200,
        height: isMobileLock ? 1920 : 630,
        headers: {
          'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=3600',
        },
      },
    );
  } catch {
    return new Response('Failed to generate plan card', {
      status: 500,
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
