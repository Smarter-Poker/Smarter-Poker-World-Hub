/**
 * ManageSeriesAndModeration — Unifies Repeat A Game recurring schedule generation and
 * Group Moderation directly inside World Hub's /hub/commander/home-games/[id]/manage
 * so hosts never have to leave the single console.
 */
import { useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';

const DAYS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

export default function ManageSeriesAndModeration({ groupId, group, onScheduled }) {
  const [weekday, setWeekday] = useState(5);
  const [startTime, setStartTime] = useState(String(group?.typical_time || '19:00').slice(0, 5));
  const [weeks, setWeeks] = useState(4);
  const [title, setTitle] = useState((group?.name || 'Home Game') + ' Weekly');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function generateRecurring(e) {
    e.preventDefault();
    if (busy || !groupId) return;
    setBusy(true);
    setStatus('');
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign In Required');
      const dates = [];
      const cursor = new Date();
      cursor.setHours(12, 0, 0, 0);
      while (dates.length < weeks) {
        cursor.setDate(cursor.getDate() + 1);
        if (cursor.getDay() === Number(weekday)) {
          dates.push(cursor.toISOString().slice(0, 10));
        }
      }
      let created = 0;
      for (const scheduledDate of dates) {
        const res = await fetch('/api/commander/home-games/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            group_id: groupId,
            title: title.trim() || 'Weekly Home Game',
            scheduled_date: scheduledDate,
            start_time: startTime,
            game_type: group?.default_game_type || 'nlhe',
            stakes: group?.default_stakes || '1/2',
            buyin_min: group?.typical_buyin_min || 100,
            buyin_max: group?.typical_buyin_max || 300,
            max_players: group?.max_players || 9,
          }),
        });
        if (res.ok) created += 1;
      }
      setStatus(created > 0 ? `Scheduled ${created} Upcoming ${created === 1 ? 'Game' : 'Games'}.` : 'No New Dates Were Added (Dates May Already Be Scheduled).');
      if (created > 0) onScheduled?.();
    } catch {
      setStatus('Could Not Schedule Recurring Dates. Check Permissions And Try Again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="cmd-panel p-4 mb-4">
      <summary className="min-h-[44px] flex items-center font-bold text-white cursor-pointer">
        Repeat A Game (Weekly Series)
      </summary>
      <form onSubmit={generateRecurring} className="grid gap-3 pt-3">
        <p className="text-sm text-[#b5e3ff]">Create Up To 8 Future Weekly Dates Using Your Saved Room Stakes And Capacity.</p>
        {status && <p role="status" className="text-sm text-white">{status}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-[#b5e3ff]">Series Title
            <input className="cmd-input w-full min-h-[44px] mt-1" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label className="block text-sm text-[#b5e3ff]">Day Of Week
            <select className="cmd-input w-full min-h-[44px] mt-1" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
              {DAYS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
          <label className="block text-sm text-[#b5e3ff]">Start Time
            <input type="time" className="cmd-input w-full min-h-[44px] mt-1" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
          </label>
          <label className="block text-sm text-[#b5e3ff]">Weeks Ahead
            <select className="cmd-input w-full min-h-[44px] mt-1" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
              {[2, 4, 6, 8].map((n) => <option key={n} value={n}>{n} Weeks</option>)}
            </select>
          </label>
        </div>
        <button type="submit" disabled={busy} className="cmd-btn cmd-btn-primary min-h-[44px]">
          {busy ? 'Scheduling…' : 'Schedule Weekly Series'}
        </button>
      </form>
    </details>
  );
}
