/**
 * OG Club Invite Card
 * GET /api/og/club-invite?code=ABC2345
 *
 * The 1200x630 preview image a messaging app shows for smarter.poker/i/<code>:
 * the club's logo and name, who sent the invite, and the two figure lines
 * (club members, players on the floor it plays on) worded by the database.
 * Reads fn_club_invite_resolve server-side (service role) with
 * p_count_click=false, so drawing a preview is never counted as an open.
 * Every element MUST have display:'flex' for Satori compatibility.
 */
import { ImageResponse } from '@vercel/og';
import { embeddableLogo } from '../../../src/lib/og/embeddableLogo';
import { inviteFigureLines, resolveInviteServer } from '../../../src/lib/clubInvite';

export const config = { runtime: 'edge' };

const CODE_RE = /^[A-HJ-NP-Z2-9]{7}$/;

async function lookup(code) {
    // Server-side, with the service role; a preview is never counted as an open.
    const data = await resolveInviteServer(code, { countClick: false });
    return data?.found ? data : null;
}

// Satori renders png, jpeg and gif only, and a logo it cannot fetch throws the
// whole card into a 500. So the logo is fetched here first and embedded as a
// data URL; anything else falls back to the letter avatar.
// Satori in this card draws PNG, JPEG and GIF. The fetch and its host rule
// live in src/lib/og/embeddableLogo.js.
// KINGS CLUB's own logo is stored as a site address and weighs 2.6 MB, so the
// shared picture showed a plain "K" instead of it (2026-12-23).
const SITE = 'https://smarter.poker';
const CLUB_LOGO_MAX_BYTES = 5_000_000;
const LOGO_TYPES = /^image\/(png|jpe?g|gif)\b/i;

export default async function handler(req) {
    const { searchParams } = new URL(req.url);
    const code = String(searchParams.get('code') || '').trim().toUpperCase();
    let invite = null;
    if (CODE_RE.test(code)) {
        try {
            invite = await lookup(code);
        } catch {
            invite = null;
        }
    }

    const clubName = invite?.club?.name || 'Smarter.Poker Club Arena';
    const alias = invite?.inviter?.alias || 'A Friend';
    const rawOffer = String(searchParams.get('offer') || '').trim().toLowerCase();
    const offerBadge = rawOffer === 'ticket35'
        ? { label: 'NIGHTLY $35,000 GTD - FREE TICKET INCLUDED', color: '#38bdf8', border: 'rgba(56,189,248,0.75)', bg: 'rgba(56,189,248,0.14)' }
        : rawOffer === 'chips25'
            ? { label: '25 FREE BANKROLL BUILDER CHIPS', color: '#f4f8ff', border: 'rgba(244,248,255,0.75)', bg: 'rgba(214,217,224,0.14)' }
            : null;
    const lines = inviteFigureLines(invite?.club);
    const logoSize = (lines.length > 2 || offerBadge) ? 120 : 180;
    const clubNumber = invite?.club?.club_id;
    const logo = await embeddableLogo(invite?.club?.logo_url, { types: LOGO_TYPES, origin: SITE, maxBytes: CLUB_LOGO_MAX_BYTES });

    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'linear-gradient(160deg,#050810 0%,#0b1426 55%,#050810 100%)',
                    fontFamily: 'sans-serif',
                    padding: lines.length > 2 ? 32 : 48,
                }}
            >
                <div style={{ display: 'flex', fontSize: 26, fontWeight: 800, color: '#86daff', letterSpacing: 2 }}>
                    SMARTER.POKER CLUB ARENA
                </div>
                {offerBadge ? (
                    <div
                        style={{
                            display: 'flex',
                            marginTop: 14,
                            fontSize: 24,
                            fontWeight: 800,
                            color: offerBadge.color,
                            border: `2px solid ${offerBadge.border}`,
                            background: offerBadge.bg,
                            borderRadius: 999,
                            padding: '8px 24px',
                            letterSpacing: 1,
                        }}
                    >
                        {offerBadge.label}
                    </div>
                ) : null}
                <div
                    style={{
                        display: 'flex',
                        width: logoSize,
                        height: logoSize,
                        marginTop: 28,
                        borderRadius: logoSize / 2,
                        border: '5px solid #86daff',
                        overflow: 'hidden',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#0b0f17',
                    }}
                >
                    {logo ? (
                        <img src={logo} width={logoSize} height={logoSize} style={{ objectFit: 'cover' }} />
                    ) : (
                        <div style={{ display: 'flex', fontSize: lines.length > 2 ? 52 : 84, fontWeight: 800, color: '#86daff' }}>
                            {clubName.charAt(0).toUpperCase()}
                        </div>
                    )}
                </div>
                <div style={{ display: 'flex', marginTop: 26, fontSize: 30, color: '#9aa4b2' }}>
                    <span style={{ display: 'flex', color: '#86daff', fontWeight: 800, marginRight: 10 }}>{alias}</span>
                    Invited You To Join
                </div>
                <div style={{ display: 'flex', marginTop: 8, fontSize: 64, fontWeight: 800, color: '#ffffff' }}>
                    {clubName.length > 28 ? `${clubName.slice(0, 27)}...` : clubName}
                </div>
                {clubNumber != null && String(clubNumber) !== '' ? (
                    <div style={{ display: 'flex', marginTop: 6, fontSize: 24, color: '#9aa4b2' }}>
                        {`Club ID: ${clubNumber}`}
                    </div>
                ) : null}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 22 }}>
                    {lines.map((line, i) => (
                        <div
                            key={line}
                            style={{
                                display: 'flex',
                                fontSize: 26,
                                fontWeight: 700,
                                color: i === 0 ? '#f4f8ff' : '#7fd1ff',
                                border: i === 0 ? '2px solid rgba(244,248,255,0.6)' : '2px solid rgba(47,140,255,0.6)',
                                borderRadius: 999,
                                padding: '8px 22px',
                                marginTop: i === 0 ? 0 : 12,
                            }}
                        >
                            {line}
                        </div>
                    ))}
                </div>
            </div>
        ),
        {
            width: 1200,
            height: 630,
            headers: { 'Cache-Control': 'public, max-age=600, s-maxage=600' },
        }
    );
}
