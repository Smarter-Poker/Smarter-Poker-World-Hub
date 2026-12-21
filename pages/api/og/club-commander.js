/**
 * Dynamic OpenGraph Card Generator for Club Commander B2B SEO Pages
 * GET /api/og/club-commander?title=...&category=...&subtitle=...
 *
 * House style: #SMARTERDESIGN (0px corners, navy/cyan/emerald palette,
 * zero banned gold/purple hexes, zero em/en dashes).
 */
import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

function cleanParam(raw, fallback, maxLen) {
  const txt = String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!txt) return fallback;
  return txt.slice(0, maxLen).trim();
}

export default function handler(req) {
  const { searchParams } = new URL(req.url);
  const title = cleanParam(
    searchParams.get('title'),
    'Club Commander Poker Room Software',
    64,
  );
  const category = cleanParam(
    searchParams.get('category'),
    'B2B Poker Room Operating System',
    38,
  );
  const subtitle = cleanParam(
    searchParams.get('subtitle'),
    'Cloud Waitlists, Tournament Clocks, Floor TV Displays & Free Website Embeds',
    110,
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #040b16 0%, #0a1a2b 58%, #061424 100%)',
          padding: '54px 62px',
          border: '6px solid #00d4ff',
          fontFamily: 'Inter, sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              padding: '8px 16px',
              background: 'rgba(0, 212, 255, 0.14)',
              border: '1px solid #00d4ff',
              color: '#00d4ff',
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
            }}
          >
            {category}
          </div>
          <div style={{ display: 'flex', color: '#34d399', fontSize: 22, fontWeight: 800 }}>
            SMARTER.POKER / CLUB COMMANDER
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              display: 'flex',
              fontSize: 56,
              fontWeight: 900,
              color: '#f8fafc',
              lineHeight: 1.12,
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 26,
              color: '#cbd5e1',
              lineHeight: 1.4,
            }}
          >
            {subtitle}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '2px solid rgba(148, 184, 224, 0.28)',
            paddingTop: '22px',
          }}
        >
          <div style={{ display: 'flex', gap: '24px', fontSize: 20, fontWeight: 700, color: '#94a3b8' }}>
            <span style={{ color: '#34d399' }}>$0 Server CapEx</span>
            <span>Any Smart TV &amp; Tablet</span>
            <span>Free Venue Claim &amp; Embeds</span>
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 800, color: '#00d4ff' }}>
            Smarter.Poker/Club-Commander
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    },
  );
}
