/**
 * Dynamic OpenGraph Personalized Club Commander Room Preview Card (1200x630)
 * GET /api/og/commander-room-preview?org=Texas+Card+House&city=Austin&state=TX&tables=18
 *
 * House style: #SMARTERDESIGN (0px corners, navy/cyan/emerald hardware,
 * zero yellow/amber/gold/purple, zero em/en dashes, zero dollar signs,
 * strict Title Case). Every JSX <div> carries display:'flex' for Satori.
 */
import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

function cleanPreviewText(raw, fallback = '', maxLen = 72) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\$/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, '-')
    .replace(/[^\u0020-\u007E\u00A0-\u017F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function cleanBoundedTables(raw, min = 1, max = 300, fallback = 12) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function buildCommanderRoomPreviewModel(searchParams) {
  const get = (k) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(k);
    const v = searchParams[k];
    return Array.isArray(v) ? v[0] : (v ?? null);
  };

  const orgName = cleanPreviewText(
    get('org') || get('title') || get('name'),
    'Your Live Poker Room',
    64
  );
  const rawCity = cleanPreviewText(get('city'), '', 42);
  const rawState = cleanPreviewText(get('state'), '', 12).toUpperCase();
  const locationLabel =
    rawCity && rawState
      ? `${rawCity}, ${rawState}`
      : rawCity || rawState || 'United States';
  const tables = cleanBoundedTables(get('tables'), 1, 300, 12);
  const tablesLabel = `${tables} ${tables === 1 ? 'Table' : 'Tables'} Pre-Configured`;
  const meterSlots = Math.min(12, Math.max(4, tables));

  return {
    orgName,
    city: rawCity || 'Local Metro',
    state: rawState || 'US',
    locationLabel,
    tables,
    tablesLabel,
    surfacesLine: 'Live Waitlist Desk · Lobby TV · Tournament Clocks',
    readyBadge: '24/7 Sample Ready',
    meterSlots,
  };
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const model = buildCommanderRoomPreviewModel(searchParams);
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
            background: 'linear-gradient(135deg, #060d1a 0%, #0b1629 54%, #040914 100%)',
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
              background: 'linear-gradient(90deg, #1877F2 0%, #38bdf8 55%, #0284c7 100%)',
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
                  border: '1px solid #0ea5e9',
                  letterSpacing: 1.1,
                }}
              >
                Club Commander Floor Preview
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 16px',
                borderRadius: 0,
                background: 'rgba(56,189,248,0.16)',
                border: '1px solid #38bdf8',
                color: '#38bdf8',
                fontSize: 15,
                fontWeight: 800,
                letterSpacing: 0.8,
              }}
            >
              {model.readyBadge}
            </div>
          </div>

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
                fontSize: 20,
                fontWeight: 800,
                color: '#38bdf8',
                marginBottom: 10,
                letterSpacing: 0.6,
              }}
            >
              {model.locationLabel}
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: model.orgName.length > 40 ? 44 : 52,
                fontWeight: 900,
                color: '#F2F7FF',
                lineHeight: 1.12,
                letterSpacing: -0.5,
                maxWidth: 1040,
              }}
            >
              {model.orgName}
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
              {model.surfacesLine}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                marginTop: 22,
                width: '100%',
              }}
            >
              {slotIndexes.map((idx) => (
                <div
                  key={`table-slot-${idx}`}
                  style={{
                    display: 'flex',
                    flex: 1,
                    height: 20,
                    marginRight: idx < slotIndexes.length - 1 ? 8 : 0,
                    borderRadius: 0,
                    background: idx < Math.ceil(model.meterSlots * 0.75) ? '#38bdf8' : '#0d192b',
                    border: '1px solid #38bdf8',
                  }}
                />
              ))}
            </div>
          </div>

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
                  border: '1px solid #0ea5e9',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    letterSpacing: 1,
                  }}
                >
                  Floor Capacity
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 22,
                    fontWeight: 900,
                    color: '#38bdf8',
                    marginTop: 5,
                  }}
                >
                  {model.tablesLabel}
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
                  border: '1px solid #0ea5e9',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    letterSpacing: 1,
                  }}
                >
                  Live Waitlist
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 22,
                    fontWeight: 900,
                    color: '#38bdf8',
                    marginTop: 5,
                  }}
                >
                  2-Way SMS &amp; Lobby TV
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #0ea5e9',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    letterSpacing: 1,
                  }}
                >
                  Instant Access
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 22,
                    fontWeight: 900,
                    color: '#F2F7FF',
                    marginTop: 5,
                  }}
                >
                  {model.readyBadge}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 18,
                fontWeight: 800,
                color: '#E6EDF3',
                letterSpacing: 0.4,
                paddingBottom: 6,
              }}
            >
              Smarter.Poker/Commander/Demo
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
        },
      }
    );
  } catch {
    return new Response('Failed To Generate Commander Room Preview Card', { status: 500 });
  }
}
