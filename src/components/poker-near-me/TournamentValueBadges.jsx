import { openQuickSignup } from '../seo/quickSignup';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import React, { useEffect, useState } from 'react';
import { computeTournamentValueBadges, tournamentReminderPlan } from '../../lib/poker-near-me/tournamentValue.mjs';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';

const TONE_STYLES = {
  emerald: {
    border: '1px solid rgba(56, 189, 248, 0.5)',
    background: 'rgba(56, 189, 248, 0.16)',
    color: '#7dd3fc',
  },
  sky: {
    border: '1px solid rgba(56, 189, 248, 0.5)',
    background: 'rgba(56, 189, 248, 0.16)',
    color: '#7dd3fc',
  },
  royal: {
    border: '1px solid rgba(59, 130, 246, 0.55)',
    background: 'rgba(37, 99, 235, 0.2)',
    color: '#93c5fd',
  },
  cyan: {
    border: '1px solid rgba(6, 182, 212, 0.55)',
    background: 'rgba(8, 145, 178, 0.2)',
    color: '#a5f3fc',
  },
  slate: {
    border: '1px solid rgba(148, 163, 184, 0.38)',
    background: 'rgba(148, 163, 184, 0.14)',
    color: '#cbd5e1',
  },
};
TONE_STYLES.amber = TONE_STYLES.royal;
TONE_STYLES.purple = TONE_STYLES.cyan;

export default function TournamentValueBadges({ tournament, max = 3, style = {} }) {
  const badges = computeTournamentValueBadges(tournament).slice(0, max);
  if (badges.length === 0) return null;
  return (
    <span
      className="pnm-tv-badges"
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: '5px',
        alignItems: 'center',
        ...style,
      }}
    >
      {badges.map((b) => {
        const tone = TONE_STYLES[b.tone] || TONE_STYLES.slate;
        return (
          <span
            key={b.id}
            data-badge={b.id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '12px',
              fontWeight: 600,
              lineHeight: 1.25,
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
              ...tone,
            }}
          >
            {b.label}
          </span>
        );
      })}
    </span>
  );
}

const REMINDER_API = '/api/poker/tournament-alerts?reminder';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// One read of the player's reminders serves every card on the page.
let saved = { account: null, ids: null, load: null };
const watchers = new Set();
const announce = () => watchers.forEach((update) => update((n) => n + 1));

async function reminderRequest(url, options = {}) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Please Sign In Again.');
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer?.success) throw new Error(answer?.error || 'Reminder Not Saved. Please Try Again.');
  return answer;
}

function loadReminders(account) {
  if (saved.account === account && (saved.ids || saved.load)) return;
  const entry = { account, ids: null, load: null };
  entry.load = reminderRequest(REMINDER_API)
    .then((answer) => { entry.ids = new Set(answer.reminders); })
    .catch(() => { entry.load = null; })
    .finally(announce);
  saved = entry;
}

/** Saying you are going asks for the reminder too. Quiet when none could be sent. */
export async function remindMeToo(account, tournament, timeZone) {
  const id = String(tournament?.id || '');
  if (!account || !UUID.test(id) || !tournamentReminderPlan(tournament, timeZone, new Date())) return null;
  try {
    const answer = await reminderRequest(REMINDER_API, { method: 'POST', body: JSON.stringify({ reminder: id }) });
    if (!answer.reminding) return null;
    if (saved.account !== account || !saved.ids) saved = { account, ids: new Set(), load: null };
    saved.ids.add(id);
    announce();
    return new Date(answer.sends_at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  } catch { return null; }
}

/** "Remind Me" for one dated tournament. Hidden when no reminder could be sent. */
export function TournamentReminderButton({ tournament, timeZone, className, style }) {
  const [account, setAccount] = useState(null);
  const [now, setNow] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [, redraw] = useState(0);
  const id = String(tournament?.id || '');

  useEffect(() => {
    watchers.add(redraw);
    const user = getAuthUserId() || null;
    setAccount(user);
    setNow(new Date());
    if (user) loadReminders(user);
    return () => { watchers.delete(redraw); };
  }, []);

  if (!now || !UUID.test(id)) return null;
  const on = Boolean(account && saved.account === account && saved.ids?.has(id));
  const plan = tournamentReminderPlan(tournament, timeZone, now);
  if (!plan && !on) return null;

  if (!account) {
    return (
      <button type="button" className={className} style={style} data-testid="tournament-reminder"
        onClick={() => openQuickSignup({ source: 'tournament_reminder', title: 'Get A Reminder Before It Starts, Free', redirectPath: window.location.pathname + window.location.search })}>
        Remind Me
      </button>
    );
  }

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const answer = on
        ? await reminderRequest(`${REMINDER_API}=${id}`, { method: 'DELETE' })
        : await reminderRequest(REMINDER_API, { method: 'POST', body: JSON.stringify({ reminder: id }) });
      if (saved.account !== account || !saved.ids) saved = { account, ids: new Set(), load: null };
      if (answer.reminding) saved.ids.add(id); else saved.ids.delete(id);
      if (answer.reminding) {
        trackPnmAttribution('reminder_set', { surface: 'tournament' });
        setNote(`Set For ${new Date(answer.sends_at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
          + (answer.push === false ? '. Shows In Your Notifications; Turn On Push To Get It On This Device.' : ''));
      }
      announce();
    } catch (error) {
      setNote(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={className} style={style} data-testid="tournament-reminder"
        aria-pressed={on} disabled={busy} onClick={toggle}
        title={plan?.closes ? '30 Minutes Before Late Registration Closes' : '60 Minutes Before It Starts'}>
        {on ? 'Reminder On' : 'Remind Me'}
      </button>
      {note && <span role="status" style={{ flexBasis: '100%', fontSize: '12px', color: '#cbd5e1' }}>{note}</span>}
    </>
  );
}
