import React from 'react';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

export default function SmarterScheduleAlertBar({
  variant = 'series-2027',
  label = '2027 Poker Series',
  redirectPath = '/poker-series/2027',
}) {
  const isDaily = variant === 'daily';
  const unlockKey = isDaily ? 'daily-tournament-alert' : 'series-2027-alert';
  const source = isDaily ? 'daily-tournaments-alert-bar' : 'series-2027-alert-bar';

  const heading = isDaily
    ? `Save ${label} Rooms & Get Tonight's Guarantee Alerts Free`
    : `Get Instant Alert When Official ${label} Dates & Structure PDFs Drop`;
  const subcopy = isDaily
    ? 'Bookmark Favorite Nightly Schedules, Sync To Your Calendar, And Track Your Live Bankroll With One Free Account.'
    : 'Create A Free Account In 10 Seconds To Follow Stops, Save Your 2027 Calendar, And Unlock Free ICM Prep Tools.';
  const ctaText = isDaily ? 'Save Schedule & Alerts Free' : 'Notify Me When Dates Drop';

  const handleClick = () => {
    trackSeoFunnelEvent('seo_local_action_bar_click', { variant, label, redirectPath });
    openQuickSignup({
      unlockKey,
      eyebrow: isDaily ? 'Free Tournament Tracker' : 'Free 2027 Schedule Alerts',
      title: heading,
      subtitle: subcopy,
      benefits: ['100% Free Forever', '1-Tap Google Or Email Signup', 'Sync Calendar & Bankroll'],
      redirectPath,
      source,
    });
  };

  return (
    <section
      aria-label={heading}
      data-testid="smarter-schedule-alert-bar"
      style={{
        background: '#0A1A2B',
        border: '1px solid rgba(0, 212, 255, 0.4)',
        padding: '14px 18px',
        margin: '14px 0 20px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ flex: '1 1 320px' }}>
        <div style={{ fontSize: 14.5, fontWeight: 900, color: '#F8FAFC', marginBottom: 4 }}>
          {heading}
        </div>
        <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.45 }}>
          {subcopy}
        </div>
      </div>
      <button
        type="button"
        onClick={handleClick}
        style={{
          padding: '10px 16px',
          background: '#00D4FF',
          color: '#06101F',
          fontWeight: 900,
          fontSize: 13,
          border: 'none',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {ctaText}
      </button>
    </section>
  );
}
