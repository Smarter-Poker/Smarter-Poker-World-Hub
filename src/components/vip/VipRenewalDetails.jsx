import { useEffect, useState } from 'react';
import { vipDeadline, vipReminder } from '../../lib/store/vipMemberTools.mjs';
import m from './VipManage.module.css';

export function VipRenewalDetails({ membership }) {
  const [now, setNow] = useState(Date.now);
  const deadline = vipDeadline(membership, now);
  useEffect(() => {
    if (!deadline) return;
    // Update the displayed clock only. No payment, fetch or retry.
    const timer = setTimeout(() => setNow(Date.now()), Math.min(3600000, deadline.when - now));
    return () => clearTimeout(timer);
  }, [deadline?.when, now]);
  if (!deadline) return null;
  const calendar = vipReminder(membership, now);
  return (
    <div className={m.notice}>
      <strong>{deadline.label} · {deadline.remaining}</strong>
      {Number.isSafeInteger(deadline.amount) && (
        <p>Estimated Next Payment · ${(deadline.amount / 100).toFixed(2)}</p>
      )}
      <p>
        <time dateTime={new Date(deadline.when).toISOString()}>
          {new Date(deadline.when).toLocaleString('en-US', {
            timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short',
          })} Central
        </time>
      </p>
      <a className={m.helpLink} download="vip-reminder.ics"
        href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendar)}>
        Add Calendar Reminder
      </a>
      <p className={m.finePrint}>One Event Only. Update Your Calendar If Your Plan Changes.</p>
    </div>
  );
}
