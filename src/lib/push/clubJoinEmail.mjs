// Email is opt-in. The receipt trigger batches bursts by recipient/minute.
// The claim rechecks verified delivery, global preferences and eligibility.
import { sendEmail } from '../dailyDigest/delivery.mjs';

const text = 'Your club has new membership activity. Open Smarter.Poker to see your club activity.\n\nhttps://smarter.poker/hub/club-arena/\n\nManage club alerts at https://smarter.poker/hub/settings/notifications';

export async function deliverClubJoinEmails(db, send = sendEmail) {
    const { data, error } = await db.rpc('claim_join_delivery_mail');
    if (error || !Array.isArray(data)) throw new Error('Club join email claim failed');
    const outcomes = await Promise.all(data.map(async ({ notification_id, claim, address, summary_count }) => {
        if (!notification_id || !claim || !address) return false;
        const daily = Number.isSafeInteger(summary_count) && summary_count > 0;
        const intro = daily ? summary_count + (summary_count === 1 ? ' club join' : ' club joins') + ' since your last daily cutoff.' : '';
        let provider = null;
        try {
            const result = await send({
                to: [address], from: 'Smarter.Poker <noreply@smarter.poker>',
                subject: daily ? 'Daily Club Join Summary' : 'New Club Activity',
                text: daily ? intro + '\n\n' + text : text,
                html: (daily ? '<p>' + intro + '</p>' : '') + '<p>Your club has new membership activity.</p><p><a href="https://smarter.poker/hub/club-arena/">Open Club Arena</a></p><p><a href="https://smarter.poker/hub/settings/notifications">Manage Club Alerts</a></p>',
                idempotencyKey: 'club-join/' + notification_id,
            });
            if (result?.ok && result.id) provider = String(result.id);
        } catch { /* Keep the same provider key after an ambiguous send. */ }
        const ack = await db.rpc('finish_club_join_email', {
            p_notification: notification_id, p_claim: claim, p_provider_id: provider,
        });
        return Boolean(provider && !ack.error && ack.data === true);
    }));
    return { sent: outcomes.filter(Boolean).length, unconfirmed: outcomes.filter(x => !x).length };
}
