/**
 * Dark-Themed Error Boundary for /display/[slug] Room Wall-TV Board
 *
 * Prevents white Next.js crash screens on unattended Smart TVs.
 * Shows a dark recovery banner with bounded in-memory retries and
 * sessionStorage rate-limited automatic page reload.
 */
import React from 'react';

const RELOAD_LOG_KEY = 'sp_tv_display_reload_history';
const MAX_IN_MEMORY_RETRIES = 2;
const IN_MEMORY_RETRY_DELAY_MS = 5000;
const RELOAD_DELAY_MS = 12000;
const RELOAD_COOLDOWN_MS = 60 * 1000;
const RELOAD_WINDOW_MS = 10 * 60 * 1000;
const MAX_RELOADS_PER_WINDOW = 3;

function canScheduleReload(nowMs = Date.now()) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    const raw = window.sessionStorage.getItem(RELOAD_LOG_KEY);
    const list = Array.isArray(JSON.parse(raw || '[]')) ? JSON.parse(raw || '[]') : [];
    const recent = list.filter((ts) => Number.isFinite(ts) && nowMs - ts < RELOAD_WINDOW_MS);
    if (recent.length >= MAX_RELOADS_PER_WINDOW) return false;
    const last = recent[recent.length - 1];
    if (Number.isFinite(last) && nowMs - last < RELOAD_COOLDOWN_MS) return false;
    recent.push(nowMs);
    window.sessionStorage.setItem(RELOAD_LOG_KEY, JSON.stringify(recent));
    return true;
  } catch {
    return false;
  }
}

export default class TvDisplayErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      retryCount: 0,
      reloadingScheduled: false,
    };
    this.retryTimer = null;
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    try {
      console.error('[TvDisplayErrorBoundary] Board Render Error:', error, info?.componentStack || '');
    } catch {
      // Ignore console errors on restricted TV webviews
    }
    this.scheduleRecovery();
  }

  componentWillUnmount() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  scheduleRecovery() {
    if (this.retryTimer) clearTimeout(this.retryTimer);

    if (this.state.retryCount < MAX_IN_MEMORY_RETRIES) {
      this.retryTimer = setTimeout(() => {
        this.setState((prev) => ({
          hasError: false,
          retryCount: prev.retryCount + 1,
        }));
      }, IN_MEMORY_RETRY_DELAY_MS);
      return;
    }

    if (canScheduleReload()) {
      this.setState({ reloadingScheduled: true });
      this.retryTimer = setTimeout(() => {
        try {
          if (typeof window !== 'undefined') window.location.reload();
        } catch {
          // Ignore reload failure
        }
      }, RELOAD_DELAY_MS);
    }
  }

  handleManualReload = () => {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    try {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    } catch {
      this.setState({ hasError: false });
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        data-testid="tv-display-error-recovery"
        role="alert"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          background: '#060D1A',
          color: '#F8FAFC',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 32,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            maxWidth: 620,
            width: '100%',
            background: '#0F172A',
            border: '1px solid #334155',
            borderRadius: 16,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: '#38BDF8', letterSpacing: '0.08em' }}>
            SMARTER.POKER LIVE FLOOR DISPLAY
          </div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900, color: '#FFFFFF' }}>
            Reconnecting Live Board
          </h1>
          <p style={{ margin: 0, fontSize: 16, color: '#CBD5E1', lineHeight: 1.5 }}>
            {this.state.reloadingScheduled
              ? 'Display Recovery Is Reloading The Wall Board Automatically.'
              : 'Temporary Display Interruption Detected. Attempting Automatic Recovery Now.'}
          </p>
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              onClick={this.handleManualReload}
              style={{
                padding: '12px 22px',
                borderRadius: 10,
                border: '1px solid #38BDF8',
                background: '#1E293B',
                color: '#FFFFFF',
                fontSize: 15,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Reload Display Now
            </button>
          </div>
        </div>
      </div>
    );
  }
}
