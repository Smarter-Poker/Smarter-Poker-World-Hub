import React, { useEffect, useRef } from 'react';
import { acquireScrollLock } from '../../../lib/scrollLock';
import PokerNearMeConsole from '../PokerNearMeConsole';
import SafariLocation, { installedOnIOS } from './SafariLocation';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
const INSTRUCTIONS = {
  ios: [
    'Open Settings on your iPhone or iPad',
    'Open Privacy & Security, then Location Services',
    'Allow location for Safari or your current browser',
    'Return here and try location again',
  ],
  installed: [
    'Open Settings, Privacy & Security, Location Services.',
    'Choose While Using If Smarter.Poker Is Listed. Safari Access Is Separate.',
    'After Changing Access, Reload The App And Tap The Location Arrow Again.',
  ],
  android: [
    'Open Settings and confirm Location is on',
    'Open App Permissions for your browser',
    'Allow location while using the browser',
    'Return here and try location again',
  ],
  desktop: [
    'On Mac, Open System Settings, Privacy & Security, Location Services.',
    'Enable Your Browser. For The Chrome App, Look For Google Chrome.',
    'Allow Location For Smarter.Poker In Site Settings. Keep This Window Visible And Try Location Again.',
  ],
};

export default function LocationEnablePopup({
  gpsError,
  gpsBlocked,
  showEnablePopup,
  setShowEnablePopup,
  handleGpsClick,
  deviceType,
  setShowManualLocation,
  dismissLocationPrompt,
  onSafariImport,
}) {
  const dialogRef = useRef(null);
  const retryRef = useRef(null);
  const returnFocusRef = useRef(null);
  const standalone = deviceType === 'ios' && installedOnIOS();
  // WebKit may cache denial until this document is replaced. Reload only
  // on request. A fresh tap after reload still owns the permission prompt.
  const reload = gpsBlocked && deviceType === 'ios';
  const safeDeviceType = INSTRUCTIONS[deviceType] ? deviceType : 'desktop';

  const closePopup = () => {
    setShowEnablePopup(false);
    dismissLocationPrompt();
  };

  useEffect(() => {
    if (!showEnablePopup) return undefined;
    const releaseScrollLock = acquireScrollLock('LocationEnablePopup');
    returnFocusRef.current = document.activeElement;
    const frame = requestAnimationFrame(() => retryRef.current?.focus());

    const handleKeyDown = (event) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closePopup();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll(FOCUSABLE));
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      releaseScrollLock();
      returnFocusRef.current?.focus?.();
    };
  }, [showEnablePopup]);

  if (!showEnablePopup) return null;

  return (
    <div
      className="pnm-console-dialog-overlay pnm-console-dialog-overlay--location"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closePopup();
      }}
    >
      <section
        ref={dialogRef}
        className="pnm-console-dialog-shell pnm-console-dialog-shell--location"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pnm-location-permission-title"
        aria-describedby="pnm-location-permission-description"
        tabIndex={-1}
      >
        <PokerNearMeConsole
          as="div"
          className="pnm-console-dialog"
          crest="locator"
          eyebrow={gpsBlocked ? 'Location Blocked' : 'Location Recovery'}
          title={gpsBlocked ? 'GPS Access Denied' : 'Enable Location'}
          titleId="pnm-location-permission-title"
          plates={{
            secondary: {
              label: 'Enter Manually',
              onClick: () => {
                setShowEnablePopup(false);
                setShowManualLocation(true);
              },
              'aria-label': 'Enter location manually',
            },
            primary: {
              label: reload ? 'Reload App' : 'Try Location',
              ink: 'blue',
              buttonRef: retryRef,
              onClick: () => {
                // Closing runs useModalHistory cleanup, whose back navigation
                // can cancel a document reload in standalone WebKit.
                if (reload) return window.location.reload();
                setShowEnablePopup(false);
                handleGpsClick({ fromModal: true });
              },
              'aria-label': reload ? 'Reload app after changing location permission' : 'Try enabling location',
            },
          }}
        >
          <div className="pnm-console-dialog__body">
            {gpsError && <p role="alert" className="pnm-console-dialog__error">{gpsError}</p>}
            <p id="pnm-location-permission-description" className="pnm-console-dialog__copy">
              Use Your Position For Nearby Rooms And Distance-Aware Results.
            </p>
            <div className="pnm-console-dialog__instructions">
              <span className="pnm-console-dialog__label">
                {safeDeviceType === 'ios' ? 'iPhone / iPad' : safeDeviceType === 'android' ? 'Android' : 'Desktop Browser'}
              </span>
              <ol>
                {INSTRUCTIONS[standalone ? 'installed' : safeDeviceType].map((instruction) => <li key={instruction}>{instruction}</li>)}
              </ol>
            </div>
            {standalone && <SafariLocation onImport={onSafariImport} />}
          </div>
        </PokerNearMeConsole>
        <button
          type="button"
          className="pnm-console-dialog__close"
          onClick={closePopup}
          aria-label="Close location instructions"
        >
          Close
        </button>
      </section>
    </div>
  );
}
