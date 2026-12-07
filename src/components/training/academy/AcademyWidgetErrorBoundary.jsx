/**
 * AcademyWidgetErrorBoundary
 * ===========================================================================
 * Isolates dynamic Academy sandboxes, Felt Lab, and below-the-fold cards so a
 * browser chunk blip or restricted WebView API can never white-screen the
 * rest of the Academy experience.
 * ===========================================================================
 */

import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export default class AcademyWidgetErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, retryKey: 0 };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Intentionally silent in production UI; parent page remains interactive.
  }

  handleRetry = () => {
    this.setState((prev) => ({ hasError: false, retryKey: prev.retryKey + 1 }));
  };

  render() {
    if (this.state.hasError) {
      const label = this.props.label || 'Academy Module';
      return (
        <div
          role="alert"
          style={{
            padding: '18px 20px',
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.88)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={18} color="#38BDF8" aria-hidden="true" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#F8FAFC' }}>
                {label} Paused Safely
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
                Tap Reload To Refresh This Interactive Panel Without Losing Your Progress.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={this.handleRetry}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              minHeight: 44,
              borderRadius: 8,
              background: 'rgba(0, 212, 255, 0.16)',
              border: '1px solid rgba(0, 212, 255, 0.45)',
              color: '#00D4FF',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} aria-hidden="true" />
            Reload Widget
          </button>
        </div>
      );
    }

    return <React.Fragment key={this.state.retryKey}>{this.props.children}</React.Fragment>;
  }
}
