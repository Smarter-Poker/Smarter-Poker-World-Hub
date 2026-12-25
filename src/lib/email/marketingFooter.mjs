/**
 * Every promotional email says who sent it, where they are, and how to stop it. The KINGS CLUB ad offer reminders went
 * out with none of the three until 2026-12-24.
 *
 * The link stops all of them at once: it writes email_preferences.unsubscribed_at,
 * and optedOutOfEmail is asked before each promotional send. A failed lookup
 * throws, so a reminder waits an hour rather than reach someone who said stop.
 */
import { unsubscribeUrl } from '../retention/weeklyHandBreakdown.mjs';
import { POSTAL_ADDRESS as MAILING_ADDRESS } from './postalAddress.mjs';

export const POSTAL_ADDRESS = `Smarter.Poker, ${MAILING_ADDRESS}`;
const SETTINGS_URL = 'https://smarter.poker/hub/settings';

/** The two ends of a promotional email: `text` to append, `html` to append. */
export function marketingFooter(userId, env = process.env) {
    const href = unsubscribeUrl(userId, env) || SETTINGS_URL;
    return {
        text: `\n\n${POSTAL_ADDRESS}\nUnsubscribe: ${href}`,
        html: `<p style="max-width:520px;margin:14px auto 0;text-align:center;color:#8496aa;font-family:Arial,sans-serif;font-size:12px;line-height:1.6;">You're Getting This Because You Have A Smarter.Poker Account.<br>${POSTAL_ADDRESS}<br><a href="${href}" style="color:#8496aa;">Unsubscribe</a></p>`,
    };
}

/** Which of these players have unsubscribed. */
export async function optedOutOfEmail(supabase, userIds) {
    const ids = [...new Set((userIds || []).filter(Boolean))];
    if (!ids.length) return new Set();
    const out = new Set();
    // 100 at a time: a long list in one request is refused by its length.
    for (let start = 0; start < ids.length; start += 100) {
        const { data, error } = await supabase
            .from('email_preferences')
            .select('user_id, unsubscribed_at')
            .in('user_id', ids.slice(start, start + 100));
        if (error) throw new Error(`email_preferences: ${error.message}`);
        for (const row of data || []) if (row.unsubscribed_at) out.add(row.user_id);
    }
    return out;
}
