/**
 * LOCATION ENABLE MODAL — Smart platform-specific location instructions
 * 
 * Replaces raw alert() with a premium modal that detects iOS / Android / Desktop
 * and shows step-by-step instructions for enabling location services.
 * Includes "Enter Manually" fallback and auto-retry button.
 */
import React, { useState, useEffect, useCallback } from 'react';
import useAccessibleDialog from '../../hooks/useAccessibleDialog';

/**
 * Detect device type from user agent
 */
function detectDeviceType() {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

/**
 * Detect if user is in a PWA / standalone mode
 */
function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true;
}

/**
 * Detect browser name for more specific instructions
 */
function detectBrowser() {
  if (typeof navigator === 'undefined') return 'browser';
  const ua = navigator.userAgent || '';
  if (/CriOS/i.test(ua)) return 'Chrome';
  if (/FxiOS/i.test(ua)) return 'Firefox';
  if (/EdgiOS|Edg/i.test(ua)) return 'Edge';
  if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) return 'Safari';
  if (/Chrome/i.test(ua)) return 'Chrome';
  if (/Firefox/i.test(ua)) return 'Firefox';
  return 'browser';
}

const IOS_STEPS = [
  { step: '1', text: 'Open Settings on your iPhone' },
  { step: '2', text: 'Tap Privacy & Security \u2192 Location Services' },
  { step: '3', text: 'Make sure Location Services is ON' },
  { step: '4', text: 'Scroll down, tap Safari (or your browser)' },
  { step: '5', text: 'Select "While Using The App" or "Ask"' },
  { step: '6', text: 'Return here and tap the button above' },
];

const IOS_PWA_STEPS = [
  { step: '1', text: 'Open Settings on your iPhone' },
  { step: '2', text: 'Tap Privacy & Security \u2192 Location Services' },
  { step: '3', text: 'Make sure Location Services is ON' },
  { step: '4', text: 'Choose Smarter.Poker If Listed, Otherwise Safari Websites' },
  { step: '5', text: 'Select "While Using The App". If Still Blocked, Open Smarter.Poker In Safari And Allow Location' },
  { step: '6', text: 'Return here and tap the button above' },
];

const ANDROID_STEPS = [
  { step: '1', text: 'Open Settings on your phone' },
  { step: '2', text: 'Tap Location and make sure it\'s ON' },
  { step: '3', text: 'Tap App Permissions \u2192 your browser' },
  { step: '4', text: 'Select "Allow" and return here' },
];

const DESKTOP_STEPS = [
  { step: '1', text: 'Click the lock icon in your address bar' },
  { step: '2', text: 'Find "Location" \u2192 change to "Allow"' },
  { step: '3', text: 'Reload the page' },
];

export default function LocationEnableModal({ 
  isOpen,
  gpsError,
  gpsBlocked,
  onClose, 
  onRetry,
  onManualEntry,
}) {
  const [deviceType, setDeviceType] = useState('desktop');
  const [browserName, setBrowserName] = useState('browser');
  const [isPwa, setIsPwa] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const { dialogRef, initialFocusRef } = useAccessibleDialog({
    open: isOpen,
    onClose,
  });

  useEffect(() => {
    setDeviceType(detectDeviceType());
    setBrowserName(detectBrowser());
    setIsPwa(isStandalone());

  }, []);

  useEffect(() => {
    // Poker Near Me owns its active watch. Preserve permission-change
    // recovery for other callers only while their dialog is actually open.
    if (!isOpen || gpsError !== undefined || !navigator.permissions?.query) return;
    let disposed = false;
    let permission;
    const changed = () => {
      if (!disposed && permission?.state === 'granted') onRetry?.();
    };
    navigator.permissions.query({name:'geolocation'}).then(status => {
      if (disposed) return;
      permission = status;
      permission.addEventListener?.('change', changed);
    }).catch(() => { /* The retry button still requests location directly. */ });
    return () => {
      disposed = true;
      permission?.removeEventListener?.('change', changed);
    };
  }, [isOpen, gpsError, onRetry]);

  const reload = gpsBlocked && deviceType === 'ios';
  const handleRetry = useCallback(() => {
    if (reload) return window.location.reload();
    setRetrying(true);
    // Always try GPS — on iOS Safari, permissionState may report 'prompt' even when denied
    // so we always attempt and let the browser handle it
    if (onRetry) {
      onRetry();
      setRetrying(false);
      return;
    }
    // Fallback: try directly if no onRetry handler
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        () => { setRetrying(false); },
        () => { setRetrying(false); },
        { timeout: 5000 }
      );
    } else {
      setRetrying(false);
    }
  }, [onRetry, reload]);

  if (!isOpen) return null;

  const steps = reload ? [
    { step: '1', text: 'Check Settings, Privacy & Security, Location Services.' },
    { step: '2', text: 'Allow Access While Using If Listed. Safari And Home Screen Permissions Can Differ.' },
    { step: '3', text: 'Reload This Page, Then Tap Use My Location Again.' },
  ] : deviceType === 'ios'
    ? (isPwa ? IOS_PWA_STEPS : IOS_STEPS)
    : deviceType === 'android'
      ? ANDROID_STEPS
      : DESKTOP_STEPS;

  const platformLabel = deviceType === 'ios'
    ? (isPwa ? 'Smarter.Poker App' : `iPhone / ${browserName}`)
    : deviceType === 'android'
      ? `Android / ${browserName}`
      : browserName;

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 600;

  return (
    <div
      ref={dialogRef}
      className="location-enable-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-enable-title"
      aria-describedby="location-enable-description"
      onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}
      style={{
      position: 'fixed', inset: 0, zIndex: 99998,
      background: 'rgba(3,4,8,0.88)',
      display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center',
      animation: 'locModalFadeIn 0.25s ease-out',
      padding: isMobile ? 'max(env(safe-area-inset-top, 0px), 16px) 8px env(safe-area-inset-bottom, 8px)' : '20px',
    }}>
      <div className="location-enable-modal__frame" style={{
        width: isMobile ? 'min(420px, 96vw)' : 'min(460px, 94vw)',
        maxHeight: isMobile ? '78vh' : '90vh',
        overflowX: 'hidden',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        background: 'linear-gradient(160deg, rgba(18,24,40,0.98), rgba(10,16,28,0.98))',
        borderRadius: isMobile ? 18 : 22,
        border: '1.5px solid rgba(56,189,248,0.24)',
        boxShadow: isMobile ? '0 -8px 40px rgba(0,0,0,0.65), 0 0 30px rgba(56,189,248,0.1)' : '0 24px 72px rgba(0,0,0,0.65), 0 0 40px rgba(56,189,248,0.1)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
      }}>
        {/* Header */}
        <div className="location-enable-modal__header" style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: isMobile ? '14px 16px' : '20px 24px', borderBottom: '1px solid rgba(148,163,184,0.12)',
          background: 'linear-gradient(180deg, rgba(56,189,248,0.08), rgba(14,21,36,0.96))',
          position: 'sticky', top: 0, zIndex: 1,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 42, height: 42, borderRadius: '50%',
              background: 'linear-gradient(135deg, rgba(56,189,248,0.2), rgba(56,189,248,0.08))',
              border: '1px solid rgba(56,189,248,0.35)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              animation: 'locGpsPulse 2s ease-in-out infinite',
            }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4m-10-10h4m12 0h4"/>
              </svg>
            </div>
            <div>
              <div id="location-enable-title" className="location-enable-modal__title" style={{ fontSize: 18, fontWeight: 800, color: '#e6edf5', letterSpacing: '-0.3px' }}>Enable Location</div>
              <div id="location-enable-description" className="location-enable-modal__description" style={{ fontSize: 12, color: '#9fbacc', marginTop: 1 }}>{gpsError ? <span role="alert">{gpsError}</span> : 'Find Poker Rooms Near You Instantly'}</div>
            </div>
          </div>
          <button
            ref={initialFocusRef}
            type="button"
            onClick={onClose}
            className="location-enable-modal__close sp-icon-btn"
            style={{ background: 'none', border: 'none', color: '#9fbacc', cursor: 'pointer', fontSize: 24, padding: 4, lineHeight: 1, minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
            aria-label="Close"
          >&times;</button>
        </div>

        {/* Body */}
        <div className="location-enable-modal__body" style={{ padding: isMobile ? '14px 16px' : '24px' }}>
          {/* Primary CTA */}
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="location-enable-modal__primary"
            style={{
              width: '100%', padding: '12px 0', borderRadius: 12,
              border: '1px solid rgba(56,189,248,0.45)',
              background: retrying
                ? 'linear-gradient(135deg, #1a415c, #14344a)'
                : 'linear-gradient(135deg, #235d86, #19496c)',
              color: '#ffffff', fontSize: 14, fontWeight: 800,
              cursor: retrying ? 'wait' : 'pointer', fontFamily: 'inherit',
              boxShadow: '0 4px 16px rgba(56,189,248,0.25), inset 0 1px 0 rgba(255,255,255,0.1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              transition: 'all 0.2s',
              marginBottom: 14,
              opacity: retrying ? 0.7 : 1,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4m-10-10h4m12 0h4"/>
            </svg>
            {reload ? 'Reload After Permission Change' : retrying ? 'Checking...' : 'Try Enabling Location'}
          </button>

          {/* Device-specific instructions — ALWAYS show (Safari doesn't support Permissions API for geolocation) */}
          <div className="location-enable-modal__instructions" style={{
            background: 'rgba(56,189,248,0.06)',
            border: '1.5px solid rgba(56,189,248,0.18)',
            borderRadius: 12, padding: '12px 14px',
            marginBottom: 14,
          }}>
            <div style={{
              fontSize: 12, fontWeight: 700, color: '#7dd3fc',
              letterSpacing: '0.04em', marginBottom: 10,
            }}>
              {platformLabel} - How To Enable
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {steps.map(s => (
                <div key={s.step} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{
                    minWidth: 22, height: 22, borderRadius: '50%',
                    background: 'linear-gradient(135deg, rgba(56,189,248,0.22), rgba(2,132,199,0.1))',
                    border: '1.5px solid rgba(56,189,248,0.38)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 800, color: '#7dd3fc',
                    flexShrink: 0,
                  }}>{s.step}</div>
                  <div style={{ fontSize: 12, color: 'rgba(200,214,229,0.85)', lineHeight: 1.45, paddingTop: 2 }}>
                    {s.text}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop: Reload page CTA */}
            {deviceType === 'desktop' && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="location-enable-modal__reload"
                style={{
                  width: '100%', padding: '10px 0', borderRadius: 10, marginTop: 14,
                  border: '1.5px solid rgba(56,189,248,0.32)',
                  background: 'rgba(2,132,199,0.16)',
                  color: '#7dd3fc', fontSize: 13, fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'all 0.2s',
                }}
              >
                Reload Page After Enabling
              </button>
            )}
          </div>

          {/* Divider */}
          <div style={{
            textAlign: 'center', fontSize: 12, color: '#9fbacc',
            marginBottom: 16, letterSpacing: '0.08em',
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{ flex: 1, height: 1, background: 'rgba(200,214,229,0.1)' }} />
            Or
            <div style={{ flex: 1, height: 1, background: 'rgba(200,214,229,0.1)' }} />
          </div>

          {/* Manual Entry CTA */}
          {onManualEntry && (
            <button
              type="button"
              onClick={() => { onClose(); onManualEntry(); }}
              className="location-enable-modal__manual"
              style={{
                width: '100%', padding: '12px 0', borderRadius: 12,
                border: '1.5px solid rgba(56,189,248,0.22)',
                background: 'rgba(56,189,248,0.08)',
                color: '#cbd5e1', fontSize: 14, fontWeight: 600,
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'all 0.2s',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                marginBottom: 8,
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
              </svg>
              Enter Location Manually Instead
            </button>
          )}

          {/* Skip / Close */}
          <button
            type="button"
            onClick={onClose}
            className="location-enable-modal__skip"
            style={{
              width: '100%', padding: '10px 0', borderRadius: 10,
              border: 'none',
              background: 'transparent',
              color: '#9fbacc', fontSize: 13, fontWeight: 500,
              cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            Skip For Now
          </button>
        </div>
      </div>

      <style>{`
        @keyframes locModalFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes locGpsPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(56,189,248,0.4); }
          50% { box-shadow: 0 0 0 6px rgba(56,189,248,0); }
        }
      `}</style>
    </div>
  );
}
