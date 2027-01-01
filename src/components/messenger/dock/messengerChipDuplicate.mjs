import { labels, sourceLabels } from './messengerChipLabels.mjs';

// The Cashier's duplicate guard (Dan, 2026-12-29), for this chat: the same amount moved to or from
// the same person within three minutes is asked about once more, by any operator the server lets
// this one see. Club Arena's services/cashierDuplicateSendGuard.ts is the original; the sentence,
// the window and the saved list are the same, so a send made there is caught here.
const WINDOW_SECONDS = 180;
const WAIT_MS = 2500;
const SAVED = 'smarter-poker:cashier-recent-sends:v2';
export const DUPLICATE_COOLDOWN_SECONDS = 3;

const cents = value => Math.round(Number(value) * 100);
const figure = value => Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
const walletName = key => sourceLabels[String(key || '').replace(/^cashier_/, '')] || 'Their Wallet';

function saved(now) {
    try {
        const rows = JSON.parse(window.sessionStorage.getItem(SAVED) || '[]');
        return Array.isArray(rows) ? rows.filter(row => now - row?.sentAtMs < WINDOW_SECONDS * 1000) : [];
    } catch {
        return [];
    }
}

/** A move this tab confirmed, kept for when the server cannot be asked. */
export function rememberMove({ clubId, viewer, recipient, amount, wallet, direction }) {
    const now = Date.now();
    const amountCents = cents(amount);
    const scopeKey = [direction, clubId, viewer, recipient, amountCents].join(':');
    const row = {
        scopeKey,
        direction,
        clubId,
        senderId: viewer,
        recipientId: recipient,
        amountCents,
        amount,
        walletLabel: labels[wallet] || 'Their Wallet',
        sentAtMs: now,
    };
    try {
        window.sessionStorage.setItem(SAVED, JSON.stringify([row, ...saved(now)].slice(0, 80)));
    } catch {
        // A browser without storage still has the server's answer.
    }
}

/** The question to ask before moving the same chips again, or '' when nothing like it just happened. */
export async function duplicateQuestion(
    db,
    bearer,
    { clubId, viewer, recipient, name, amount, wallet, balance, direction }
) {
    const claim = direction === 'claim';
    let rows;
    try {
        const { data, error } = await db
            .rpc('fn_duplicate_movement_guard_lookup', {
                p_club_id: clubId,
                p_direction: direction,
                p_target_ids: [recipient],
                p_window_seconds: WINDOW_SECONDS,
                p_include_other_clubs: true,
            })
            .setHeader('Authorization', bearer)
            .abortSignal(AbortSignal.timeout(WAIT_MS));
        if (error || !Array.isArray(data)) throw new Error('Unreadable');
        rows = data
            .filter(row => row.target_user_id === recipient && cents(row.amount) === cents(amount))
            .map(row => ({
                seconds: Number(row.seconds_ago),
                mine: row.is_self_actor !== false,
                who: row.actor_name,
                into: walletName(claim ? row.source_wallet : row.destination_wallet),
                club: row.club_id === clubId ? '' : row.club_name || 'Another Club',
            }));
    } catch {
        const now = Date.now();
        rows = saved(now)
            .filter(
                row =>
                    row.direction === direction &&
                    row.clubId === clubId &&
                    row.senderId === viewer &&
                    row.recipientId === recipient &&
                    row.amountCents === cents(amount)
            )
            .map(row => ({ seconds: (now - row.sentAtMs) / 1000, mine: true, into: row.walletLabel, club: '' }));
    }
    const last = rows.filter(row => row.seconds <= WINDOW_SECONDS).sort((a, b) => a.seconds - b.seconds)[0];
    if (!last) return '';
    const prep = claim ? 'From' : 'To';
    const ago =
        last.seconds < 60
            ? Math.max(1, Math.round(last.seconds)) + ' Sec Ago'
            : Math.floor(last.seconds / 60) + ' Min Ago';
    return (
        `Are You Sure You Want To ${claim ? 'Claim Back' : 'Send'} ${figure(amount)} Chips Again ${prep} ${name}` +
        `${Number.isFinite(balance) ? ` (Bal ${figure(balance)})` : ''}${claim ? '' : ` (${labels[wallet]})`}? ` +
        `${last.mine || !last.who ? 'You' : last.who} Just ${claim ? 'Claimed Back' : 'Sent'} Them Chips ${ago} ${prep} ` +
        `${last.into}${last.club ? ` In ${last.club}` : ''}.` +
        (claim ? '' : ' Sent To The Wrong Wallet? Use Claim Back.')
    );
}
