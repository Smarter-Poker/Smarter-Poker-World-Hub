/** What followed each promotional notice, for the admin newsletter page. The figures are fn_promo_notice_results: different players, never percentages. */
import { TRACKED_STAGES } from '../../lib/promoCampaigns/noticeVisits.mjs';

const NAMES = {
    first_play: 'Free Chips, Never Played', out: 'Out Of Chips', low: 'Low On Chips', promo: 'Free Chips Unplayed 7 Days',
    welcome_back: 'Welcome Back Reminder', announcement: 'Announcement', club_invite: 'KINGS CLUB Invite', finish_signup: 'Finish Signup',
    vip_signup_20m: '$1 VIP Nudge', vip_followup_5d: '$1 VIP Reminder', chips_waiting: '25 Free Chips Waiting', chips_waiting_again: '25 Free Chips, Reminder', verify_for_chips: 'Facebook, Verify For Chips',
    join_club: 'Join A Club', ad_offer_first_hand: 'Ad Offer, First Hand', ad_offer_waiting: 'Ad Offer, Chips Waiting', ad_offer_reload: 'Ad Offer, Reload',
};
const CHANNELS = { any: 'All Channels', email: 'Email', sms: 'Text', bell: 'Bell', push: 'Phone Alert' };
// The other senders record only the bell row they write, under the name push.
// Some of their links do carry a code (TRACKED_STAGES); the database only knows that of the chip notices.
const tracksOpens = (r) => r.opens_tracked || TRACKED_STAGES.includes(r.stage);
export const channelName = (r) => (r.channel === 'push' && !r.opens_tracked ? CHANNELS.bell : CHANNELS[r.channel] || r.channel);
const titled = (stage) => NAMES[stage] || stage.replace(/_/g, ' ').replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase());

export default function PromoNoticeResults({ results, tableClass = '' }) {
    if (!results) return null;
    if (results.error) return <p role="alert">Notice Results Could Not Be Read.</p>;
    return (
        <section aria-label="Notice Results">
            <h3>What Followed Each Notice, Last {results.days} Days</h3>
            {results.rows.length === 0 ? <p>No Notice Has Been Delivered Yet.</p> : (
                <div className={tableClass}>
                    <table>
                        <thead><tr>{['Notice', 'Channel', 'Players Told', 'Opened', 'Played', 'Deposited', 'Still In Their 7 Days'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                        <tbody>
                            {results.rows.map((r) => (
                                <tr key={`${r.stage}:${r.channel}`}>
                                    <td>{titled(r.stage)}</td>
                                    <td>{channelName(r)}</td>
                                    <td>{r.players}</td>
                                    <td>{!tracksOpens(r) ? 'Not Tracked' : r.channel === 'bell' ? 'Counted With Phone Alert' : r.opened}</td>
                                    <td>{r.played}</td>
                                    <td>{r.deposited}</td>
                                    <td>{r.still_counting}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <p>Each Figure Counts Different Players Within 7 Days Of Being Told. It Shows What Followed, Not What The Notice Caused: Nobody Was Left Out To Compare With. A Player Told On Two Channels Is In Both Rows. Opened Means They Followed The Link. $1 VIP Visits Are Counted From January 1, 2027. Chip Notices Sent Before December 26, 2026 Counted The Bell As A Phone Alert.</p>
        </section>
    );
}
