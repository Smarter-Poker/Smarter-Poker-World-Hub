import React, { useEffect, useState } from 'react';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

function hasValidSignedInSession() {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('smarter-poker-auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.access_token || parsed?.user) return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && /^sb-.*-auth-token$/.test(k)) {
        const val = window.localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (parsed?.access_token || parsed?.user) return true;
        }
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export default function SmarterScheduleAlertBar({
  variant = 'series-2027',
  label = '2027 Poker Series',
  redirectPath = '/poker-series/2027',
}) {
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    const sync = () => setIsSignedIn(hasValidSignedInSession());
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('smarter-auth-changed', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('smarter-auth-changed', sync);
    };
  }, []);

  if (isSignedIn) return null;
  const presets = {
    daily: {
      unlockKey: 'daily-tournament-alert',
      source: 'daily-tournaments-alert-bar',
      eyebrow: 'Free Tournament Tracker',
      heading: `Save ${label} Rooms & Get Tonight's Guarantee Alerts Free`,
      subcopy: 'Bookmark Favorite Nightly Schedules, Sync To Your Calendar, And Track Your Live Bankroll With One Free Account.',
      ctaText: 'Save Schedule & Alerts Free',
    },
    venue: {
      unlockKey: 'venue-live-alert',
      source: 'venue-detail-alert-bar',
      eyebrow: 'Free Poker Room Alerts',
      heading: `Follow ${label} For Live Cash Game & Tournament Alerts Free`,
      subcopy: 'Save This Room, Unlock Live Waitlist Updates & Claim 500 Free Diamonds In 10 Seconds.',
      ctaText: 'Follow Room Free',
    },
    series: {
      unlockKey: 'series-detail-alert',
      source: 'series-detail-alert-bar',
      eyebrow: 'Free Series Tracker',
      heading: `Track ${label} Events, Structure Updates & Payout Alerts Free`,
      subcopy: 'Save Favorite Flights To Your Calendar, Follow Series Updates & Unlock 500 Free Diamonds.',
      ctaText: 'Follow Series Free',
    },
    map: {
      unlockKey: 'pnm-map-alert',
      source: 'pnm-map-alert-bar',
      eyebrow: 'Free Poker Near Me Account',
      heading: `Save Favorite ${label} & Get Live Tournament Alerts Free`,
      subcopy: 'Bookmark Rooms Near You, Track Tonight Guarantees & Unlock 500 Free Diamonds With One Tap.',
      ctaText: 'Save Favorite Rooms Free',
    },
    icm: {
      unlockKey: 'icm-spot-save',
      source: 'icm-calculator-top-bar',
      eyebrow: 'Free ICM Spot Sync',
      heading: 'Save Final-Table ICM Spots & Unlock 500 Free Diamonds',
      subcopy: 'Store Payout Structures, Compare Deal Chops & Practice 100+ Free Poker Academy Spots.',
      ctaText: 'Save ICM Spot Free',
    },
    tool: {
      unlockKey: 'calculator-spot-save',
      source: 'tool-calculator-top-bar',
      eyebrow: 'Free Poker Math Sync',
      heading: `Save ${label} Spots & Unlock 500 Free Diamonds`,
      subcopy: 'Store Your Hand Math, Compare Preset Scenarios & Practice 100+ Free Poker Academy Drills.',
      ctaText: 'Save Calculation Free',
    },
    learn: {
      unlockKey: 'learn-progress-sync',
      source: 'learn-hub-top-bar',
      eyebrow: 'Free Strategy Progress Sync',
      heading: `Save ${label} Progress & Unlock 500 Free Diamonds`,
      subcopy: 'Bookmark Completed Lessons, Unlock Printable Charts & Drill 107 Free GTO Training Games.',
      ctaText: 'Track Study Free',
    },
    compare: {
      unlockKey: 'compare-free-trial',
      source: 'compare-page-top-bar',
      eyebrow: '100% Free Alternative',
      heading: 'Try Smarter.Poker Free & Unlock 500 Free Diamonds',
      subcopy: 'Get 100+ Free Academy Lessons, 52 Zero-Paywall Calculators & Live US Poker Room Schedules In One Account.',
      ctaText: 'Start Free Account',
    },
    freerolls: {
      unlockKey: 'freerolls-daily-alert',
      source: 'freerolls-top-bar',
      eyebrow: '5 Daily Free Tournaments',
      heading: 'Get Daily Freeroll Start Alerts & Claim 500 Free Diamonds',
      subcopy: 'Register In 10 Seconds For Zero-Buy-In Daily Multi-Table Tournaments Directly In Your Browser.',
      ctaText: 'Join Next Freeroll Free',
    },
    'series-2027': {
      unlockKey: 'series-2027-alert',
      source: 'series-2027-alert-bar',
      eyebrow: 'Free 2027 Schedule Alerts',
      heading: `Get Instant Alert When Official ${label} Dates & Structure PDFs Drop`,
      subcopy: 'Create A Free Account In 10 Seconds To Follow Stops, Save Your 2027 Calendar, And Unlock Free ICM Prep Tools.',
      ctaText: 'Notify Me When Dates Drop',
    },
  };
  const cfg = presets[variant] || presets['series-2027'];
  const { unlockKey, source, eyebrow, heading, subcopy, ctaText } = cfg;

  const handleClick = () => {
    trackSeoFunnelEvent('seo_local_action_bar_click', { variant, label, redirectPath });
    openQuickSignup({
      unlockKey,
      eyebrow,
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
          minHeight: '44px',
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
