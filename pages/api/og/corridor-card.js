/**
 * Dynamic OpenGraph Poker Travel Corridor Social Card Generator
 * GET /api/og/corridor-card?title=Las+Vegas+Strip+To+Downtown&origin=Las+Vegas,+NV&airport=LAS&stops=6
 *
 * Generates a branded 1200x630 social card using @vercel/og (Satori).
 * Every JSX element MUST have display:'flex' for Satori compatibility.
 */
import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

function cardText(value, fallback = '') {
  const cleaned = String(value || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\u0020-\u007E\u00A0-\u017F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const title = cardText(searchParams.get('title'), 'Live Poker Travel Corridor').slice(0, 72);
    const origin = cardText(searchParams.get('origin'), 'North America').slice(0, 48);
    const airport = cardText(searchParams.get('airport'), '').toUpperCase().slice(0, 6);
    const stopsRaw = Number(searchParams.get('stops'));
    const stopsCount = Number.isFinite(stopsRaw) && stopsRaw > 0 ? Math.min(99, Math.round(stopsRaw)) : null;

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #050811 0%, #0d1f33 55%, #071321 100%)',
            fontFamily: 'sans-serif',
            padding: '56px 64px',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: -90,
              right: -90,
              width: 400,
              height: 400,
              borderRadius: 200,
              background: 'radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(56,189,248,0) 70%)',
              display: 'flex',
            }}
          />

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
                  color: '#38BDF8',
                  letterSpacing: 2,
                }}
              >
                SMARTER.POKER
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#E2E8F0',
                  marginLeft: 14,
                  padding: '4px 12px',
                  borderRadius: 6,
                  background: 'rgba(56,189,248,0.14)',
                  border: '1px solid rgba(56,189,248,0.35)',
                  letterSpacing: 1,
                }}
              >
                POKER TRAVEL CORRIDOR
              </div>
            </div>

            {airport && (
              <div
                style={{
                  display: 'flex',
                  fontSize: 16,
                  fontWeight: 800,
                  color: '#34D399',
                  padding: '6px 14px',
                  borderRadius: 8,
                  background: 'rgba(16,185,129,0.14)',
                  border: '1px solid rgba(16,185,129,0.35)',
                  letterSpacing: 1,
                }}
              >
                HUB: {airport}
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: 20,
              marginBottom: 20,
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: title.length > 36 ? 46 : 54,
                fontWeight: 900,
                color: '#F8FAFC',
                lineHeight: 1.15,
                letterSpacing: -0.5,
              }}
            >
              {title}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                fontSize: 24,
                fontWeight: 600,
                color: '#94A3B8',
                marginTop: 14,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  background: '#38BDF8',
                  marginRight: 12,
                }}
              />
              Origin Hub: {origin}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid rgba(148,163,184,0.22)',
              paddingTop: 22,
              width: '100%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              {stopsCount && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    marginRight: 26,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      fontSize: 22,
                      fontWeight: 800,
                      color: '#38BDF8',
                      marginRight: 8,
                    }}
                  >
                    {stopsCount}
                  </div>
                  <div style={{ display: 'flex', fontSize: 16, color: '#CBD5E1' }}>
                    Destination Cardrooms
                  </div>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  fontSize: 16,
                  fontWeight: 600,
                  color: '#34D399',
                }}
              >
                Drive Times, Rake Caps & Tax Guide
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 18,
                fontWeight: 700,
                color: '#64748B',
                letterSpacing: 0.5,
              }}
            >
              SMARTER.POKER
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        },
      }
    );
  } catch (err) {
    console.warn('[og/corridor-card] render failed:', err?.message || err);
    return new Response('Failed to generate corridor card', { status: 500 });
  }
}
