import { useEffect, useState } from 'react';
import { adminFetch } from '../../lib/admin/adminClientFetch';

// The order a player meets them (CLAUDE.md 10.73). `phone_verified` is read from
// the profile, not from a tap.
const LANES = [
  { id: 'no_code', title: 'No Referral Code', steps: [
    ['opening', 'Saw The Opening'], ['tutorial', 'Started The Tutorial'], ['welcome_card', 'Saw Welcome Aboard'],
    ['claim', 'Tapped Claim 500 Diamonds'], ['phone_verified', 'Verified Their Phone'], ['first_stop_card', 'Saw Choose Your First Stop'],
    ['kings_club', 'Chose Kings Club'], ['training', 'Chose Training'], ['poker_near_me', 'Chose Poker Near Me'], ['skip', 'Skipped Or Closed'],
  ] },
  { id: 'referral', title: 'With A Referral Code', steps: [
    ['opening', 'Saw The Opening'], ['offer', 'Saw The Offer'], ['phone_verified', 'Verified Their Phone'],
    ['tutorial', 'Started The Tutorial'],
  ] },
];

const rate = (count, of) => (of > 0 ? `${Number(count).toLocaleString()} (${Math.round((count / of) * 100)}%)` : '0');
const dayName = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const sourceName = ({ via, code, inviter }) => (via === 'ad' ? `Ad: ${code}` : via === 'referral' ? `Referral: ${inviter ? `${inviter} (${code})` : code}` : 'No Ad Or Referral Code');

// signup_scorecard's channels. "Your Own Links" is an inviter who is not a player: the owner's links in ads and email.
const CHANNELS = {
  ad: 'Ads', own_link: 'Your Own Links', friend: 'Invited By A Player Or Agent', search: 'Search Engines', ai: 'AI Assistants',
  social: 'Social Posts', email: 'Email', other: 'Other Websites And Campaigns', unknown: 'Not Known',
};
const channelName = ({ channel, inviters }) => `${CHANNELS[channel] || channel}${channel === 'friend' ? ` (${Number(inviters).toLocaleString()} ${Number(inviters) === 1 ? 'Person' : 'People'} Inviting)` : ''}`;

function ScoreTable({ caption, first, rows }) {
  return (
    <div style={{ overflowX: 'auto', marginBottom: 16 }}>
      <table style={{ width: '100%', minWidth: 520, borderCollapse: 'collapse', textAlign: 'left' }}>
        <caption style={{ textAlign: 'left', fontWeight: 700, padding: '6px 0' }}>{caption}</caption>
        <thead><tr>{[first, 'Signed Up', 'Verified', 'First Hand', 'Came Back'].map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" style={{ fontWeight: 400 }}>{row.name}</th>
              <td>{Number(row.signedUp).toLocaleString()}</td><td>{rate(row.verified, row.signedUp)}</td>
              <td>{rate(row.played, row.signedUp)}</td><td>{row.of > 0 ? rate(row.back, row.of) : 'Too Soon'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Signed up, verified, first hand, came back: each day, and each ad or referral code. */
export function SignupScorecard({ scorecard }) {
  if (!scorecard) return <p role="alert">The Daily Scorecard Could Not Be Read.</p>;
  return (
    <>
      <ScoreTable caption="Last 14 Days" first="Day" rows={scorecard.days.map((row) => ({ ...row, key: row.day, name: dayName(row.day), of: row.settled ? row.signedUp : 0 }))} />
      {scorecard.channels && <ScoreTable caption="How They Found Us, Last 14 Days" first="Found Us Through" rows={scorecard.channels.map((row) => ({ ...row, key: row.channel, name: channelName(row), of: row.couldBeBack }))} />}
      <ScoreTable caption="Each Ad And Referral Code, Last 14 Days" first="Source" rows={scorecard.sources.map((row) => ({ ...row, key: `${row.via}:${row.code}`, name: sourceName(row), of: row.couldBeBack }))} />
      {Number(scorecard.heldBack) > 0 && <p>{Number(scorecard.heldBack).toLocaleString()} More {Number(scorecard.heldBack) === 1 ? 'Account Was' : 'Accounts Were'} Refused The Signup Bonus As Duplicates And {Number(scorecard.heldBack) === 1 ? 'Is' : 'Are'} Left Out Of These Tables.</p>}
      <p>Came Back Means Seen Again On A Later Day. Players Who Signed Up Today Are Not Counted In It Yet.</p>
    </>
  );
}

/** Where new players stop in their first screens. */
export default function WelcomeFlowCard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState(7);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await adminFetch('/api/admin/welcome-flow');
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (cancelled) return;
      if (response.ok) setData(body);
      else setError(body?.error || 'The Counts Could Not Be Read.');
    })().catch(() => { if (!cancelled) setError('The Counts Could Not Be Read.'); });
    return () => { cancelled = true; };
  }, []);

  const view = data?.windows?.find((row) => row.days === days);
  if (error) return <p role="alert">{error}</p>;
  if (!view) return <p role="status">Loading New Player Screens.</p>;
  return (
    <>
      <SignupScorecard scorecard={data.scorecard} />
      <div style={{ display: 'flex', gap: 10, marginBottom: 12 }} role="group" aria-label="New Player Screens Window">
        {data.windows.map((row) => (
          <button key={row.days} type="button" aria-pressed={row.days === days} onClick={() => setDays(row.days)}>{row.days} Days</button>
        ))}
      </div>
      {LANES.map(({ id, title, steps }) => {
        const lane = view.lanes?.[id];
        const players = Number(lane?.players || 0);
        return (
          <div key={id}>
            <h3>{title}: {players.toLocaleString()} {players === 1 ? 'Player' : 'Players'}</h3>
            {players > 0 && (
              <ol>
                {steps.map(([step, label]) => {
                  const count = Number((step === 'phone_verified' ? lane.phone_verified : lane.steps?.[step]) || 0);
                  return <li key={step}><strong>{label}: {count.toLocaleString()}</strong> ({Math.round((count / players) * 100)}%)</li>;
                })}
              </ol>
            )}
          </div>
        );
      })}
    </>
  );
}
