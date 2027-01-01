/**
 * smarter.poker/go/c/<code> - the short link in a low chips notice.
 *
 * With an agent or club owner who published a number for deposits, it opens
 * the player's own messages app with the request already written, exactly as
 * the promotions page does. Mail apps drop sms: links, so the hop is here.
 * Without one it goes straight to the club wallet or the bonus page, a promo
 * reminder goes to the club lobby, and a first play notice to a table that is
 * open at that moment and takes the player's chips, or else the lobby. The
 * visit is remembered once a channel (?via=), to show whether notices work. The
 * number is read now, not when the notice was sent, and is never shown to a
 * link-preview crawler. The $1 VIP and waiting chips emails use the same link and
 * go to their own page (src/lib/promoCampaigns/noticeVisits.mjs).
 */
import Head from 'next/head';
import { useEffect } from 'react';
import { isLinkPreviewBot } from '../../../src/lib/clubInvite';
import { hostMessage } from '../../../src/lib/promoCampaigns/lowChipsEmail.mjs';
import styles from '../../../styles/LowChips.module.css';

const HOME = '/hub/club-arena/';
const go = (destination) => ({ redirect: { destination, permanent: false } });

export async function getServerSideProps({ params, query, req, res }) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const code = String(params?.code || '').toLowerCase();
    if (!/^[0-9a-f]{12}$/.test(code) || isLinkPreviewBot(req.headers['user-agent'])) return go(HOME);
    let notice = null;
    let page = null;
    try {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        const { noticePage } = await import('../../../src/lib/promoCampaigns/noticeVisits.mjs');
        const sb = createClient();
        const via = ['email', 'push'].includes(query?.via) ? query.via : null;
        // The offers that are not about one club's chips have a page of their own.
        page = await noticePage(sb, code, via);
        ({ data: notice } = await sb.rpc('fn_low_chips_visit', { p_code: code, p_via: via }));
    } catch { /* an unreadable notice still opens its page, or Club Arena */ }
    if (page) return go(page);
    if (!notice?.club_id) return go(HOME);
    const bonusPercent = Number(notice.bonus_percent) || 0;
    if (notice.stage === 'first_play' && notice.table_id) return go(`/hub/club-arena/table/${notice.table_id}`);
    if (notice.stage === 'promo' || notice.stage === 'first_play') return go(`/hub/club-arena/clubs/${notice.club_id}`);
    const wallet = `/hub/club-arena/wallet?club=${notice.club_id}`;
    const phone = notice.host?.phone;
    if (!/^\+[1-9][0-9]{7,14}$/.test(String(phone))) return go(bonusPercent > 0 ? `/hub/club-arena/clubs/${notice.club_id}/promotions` : wallet);
    const words = hostMessage({ stage: notice.stage, bonusPercent, playerNumber: notice.player_number });
    return { props: { words, wallet, club: notice.club_name, who: notice.host.kind === 'agent' ? 'Agent' : 'Club Owner', href: `sms:${phone}?&body=${encodeURIComponent(words)}` } };
}

export default function LowChipsLink({ words, wallet, club, who, href }) {
    // A phone opens the message by itself; the button is there when it does not.
    useEffect(() => {
        if (window.matchMedia('(pointer: coarse)').matches) window.location.href = href;
    }, [href]);
    return (
        <main className={styles.page}>
            <Head><title>{`Text Your ${who} | Smarter.Poker`}</title><meta name="robots" content="noindex,nofollow" /></Head>
            <div className={styles.card}>
                <img className={styles.logo} src="/images/email/smarter-poker-logo.png" alt="Smarter.Poker" width="130" />
                <h1 className={styles.title}>Text Your {who}</h1>
                <p className={styles.lead}>Get More Chips In {club}. Your Message Is Already Written.</p>
                <p className={styles.words}>{words}</p>
                <a className={styles.blue} href={href}>Open My Messages</a>
                <a className={styles.chrome} href={wallet}>Open My Club Wallet</a>
            </div>
        </main>
    );
}
