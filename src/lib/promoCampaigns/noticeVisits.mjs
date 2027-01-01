/**
 * Who came back from a promotional notice, and through which channel.
 *
 * fn_low_chips_visit(code, via) is the one writer of low_chip_notices.opened. It
 * keeps the first visit of each channel: 'email', 'push', or, with neither named,
 * 'link', which for the VIP nudge is the card in Messenger.
 */
const CODE_IN_LINK = /\/go\/c\/([0-9a-f]{12})(?:[/?#]|$)/i;

/** Where /go/c sends each notice that is not about one club's chips. */
export const NOTICE_PAGES = Object.freeze({
    vip_signup_20m: (via) => `/hub/vip-membership/monthly?entry=vip_nudge_${via || 'message'}`,
    vip_followup_5d: (via) => `/hub/vip-membership/monthly?entry=vip_nudge_${via || 'message'}`,
    chips_waiting: () => '/hub/verify-phone',
    chips_waiting_again: () => '/hub/verify-phone',
});

/** The notices whose own links carry their code. */
export const TRACKED_STAGES = Object.freeze(Object.keys(NOTICE_PAGES));

/** The page for a notice's code, or null when the code belongs to a chip notice. */
export async function noticePage(sb, code, via) {
    const { data, error } = await sb.from('low_chip_notices').select('stage').eq('code', code).limit(1);
    if (error) throw new Error(`low_chip_notices: ${error.message}`);
    return NOTICE_PAGES[data?.[0]?.stage]?.(via) || null;
}

/** The link in an email was clicked (Resend's email.clicked). True when it was one of ours. */
export async function recordClickedLink(sb, url) {
    const code = CODE_IN_LINK.exec(String(url || ''))?.[1]?.toLowerCase();
    if (!code) return false;
    const { error } = await sb.rpc('fn_low_chips_visit', { p_code: code, p_via: 'email' });
    if (error) throw new Error(`fn_low_chips_visit: ${error.message}`);
    return true;
}

/** This player opened the VIP page from the nudge. False when they had none. */
export async function recordOwnNoticeVisit(sb, userId, via) {
    const { data, error } = await sb.from('low_chip_notices').select('code')
        .eq('user_id', userId).in('stage', ['vip_signup_20m', 'vip_followup_5d']).order('created_at', { ascending: false }).limit(1);
    if (error) throw new Error(`low_chip_notices: ${error.message}`);
    if (!data?.[0]?.code) return false;
    const visit = await sb.rpc('fn_low_chips_visit', { p_code: data[0].code, p_via: via === 'message' ? null : via });
    if (visit.error) throw new Error(`fn_low_chips_visit: ${visit.error.message}`);
    return true;
}
