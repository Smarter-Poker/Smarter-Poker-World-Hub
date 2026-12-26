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
