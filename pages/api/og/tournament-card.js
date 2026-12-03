/**
 * OG Tournament Result Card Image Generator
 * GET /api/og/tournament-card?placement=3&event=Main Event&buyin=$500&prize=$5000&player=Dan&venue=Horseshoe
 *
 * Generates a shareable tournament result card image using @vercel/og
 * Every element MUST have display:'flex' for Satori compatibility.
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

function getPlacementBadge(p) {
    if (p === 1) return '#1';
    if (p === 2) return '#2';
    if (p === 3) return '#3';
    return `#${p}`;
}

function getPlacementSuffix(p) {
    const mod100 = p % 100;
    if (mod100 >= 11 && mod100 <= 13) return 'th';
    if (p % 10 === 1) return 'st';
    if (p % 10 === 2) return 'nd';
    if (p % 10 === 3) return 'rd';
    return 'th';
}

export default async function handler(req) {
    try {
        const { searchParams } = new URL(req.url);
        const rawPlacement = parseInt(searchParams.get('placement') || '1', 10);
        const placement = Number.isFinite(rawPlacement) && rawPlacement > 0 ? Math.min(9999, rawPlacement) : 1;
        const event = cardText(searchParams.get('event'), 'Poker Tournament').slice(0, 80);
        const buyin = cardText(searchParams.get('buyin'), '$500').slice(0, 24);
        const prize = cardText(searchParams.get('prize'), '$0').slice(0, 24);
        const player = cardText(searchParams.get('player'), 'Smarter.Poker Player').slice(0, 48);
        const venue = cardText(searchParams.get('venue'), 'Live Poker').slice(0, 60);
        const entries = cardText(searchParams.get('entries')).slice(0, 20);
        const date = cardText(searchParams.get('date')).slice(0, 32);

        const accentColor = placement === 1 ? '#38BDF8' : placement === 2 ? '#CBD5E1' : placement === 3 ? '#34D399' : '#60A5FA';

        return new ImageResponse(
            (
                <div style={{
                    width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
                    background: 'linear-gradient(135deg, #070b18 0%, #0f1e36 45%, #070b14 100%)',
                    padding: '56px 64px', fontFamily: 'sans-serif', position: 'relative',
                }}>
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '28px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', fontSize: 28, fontWeight: 900, color: '#38BDF8', letterSpacing: 2 }}>SMARTER.POKER</div>
                            <div style={{ display: 'flex', fontSize: 16, color: '#94A3B8', marginTop: 4 }}>Tournament Result Card</div>
                        </div>
                        <div style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            minWidth: 76, height: 76, borderRadius: 38, padding: '0 16px',
                            background: 'rgba(56,189,248,0.16)', border: `3px solid ${accentColor}`,
                            fontSize: 30, fontWeight: 900, color: accentColor,
                        }}>
                            {getPlacementBadge(placement)}
                        </div>
                    </div>

                    {/* Player + Placement */}
                    <div style={{ display: 'flex', alignItems: 'center', marginBottom: '24px' }}>
                        <div style={{
                            width: 56, height: 56, borderRadius: 28,
                            background: accentColor,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 26, fontWeight: 900, color: '#04131d', marginRight: 16,
                        }}>
                            {player.charAt(0).toUpperCase()}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', fontSize: 26, fontWeight: 800, color: '#F8FAFC' }}>{player}</div>
                            <div style={{ display: 'flex', fontSize: 18, color: accentColor, fontWeight: 700 }}>
                                Finished {placement}{getPlacementSuffix(placement)} Place
                            </div>
                        </div>
                    </div>

                    {/* Event Name */}
                    <div style={{
                        display: 'flex', fontSize: 36, fontWeight: 900, color: '#FFFFFF',
                        marginBottom: '10px', lineHeight: 1.2,
                    }}>
                        {event}
                    </div>
                    <div style={{
                        display: 'flex', fontSize: 20, color: '#94A3B8', marginBottom: '24px',
                    }}>
                        {venue}{date ? ` - ${date}` : ''}
                    </div>

                    {/* Stats Row */}
                    <div style={{ display: 'flex', marginTop: 'auto', borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: '24px', gap: '48px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', fontSize: 14, color: '#94A3B8', letterSpacing: 1 }}>BUY-IN</div>
                            <div style={{ display: 'flex', fontSize: 28, fontWeight: 800, color: '#F8FAFC' }}>{buyin}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', fontSize: 14, color: '#94A3B8', letterSpacing: 1 }}>PRIZE WON</div>
                            <div style={{ display: 'flex', fontSize: 28, fontWeight: 800, color: '#4ADE80' }}>{prize}</div>
                        </div>
                        {entries && (
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <div style={{ display: 'flex', fontSize: 14, color: '#94A3B8', letterSpacing: 1 }}>FIELD</div>
                                <div style={{ display: 'flex', fontSize: 28, fontWeight: 800, color: '#F8FAFC' }}>{entries}</div>
                            </div>
                        )}
                    </div>

                    {/* Branding */}
                    <div style={{ display: 'flex', position: 'absolute', bottom: 24, right: 64, fontSize: 16, color: '#64748B', fontWeight: 700 }}>
                        SMARTER.POKER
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
        console.warn('[OG Tournament Card] Error:', err);
        return new Response('Error generating image', { status: 500 });
    }
}
