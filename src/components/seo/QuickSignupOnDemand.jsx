import { useEffect, useState } from 'react';
import { buildSignupUrl, holdQuickSignup, QUICK_SIGNUP_EVENT, takeHeldQuickSignup } from './quickSignup';

/**
 * Stands in for the signup sheet until someone opens it. The press that asked
 * for it is kept and handed over, so it is never lost. If the sheet cannot be
 * fetched, the visitor goes to the ordinary signup page instead of nowhere.
 */
export default function QuickSignupOnDemand() {
  const [Sheet, setSheet] = useState(null);

  useEffect(() => {
    if (Sheet) return undefined; // it listens for itself now
    let live = true;
    const onOpen = (event) => {
      const detail = event?.detail || {};
      holdQuickSignup(detail);
      import('./SmarterQuickSignupSheet')
        .then((m) => live && setSheet(() => m.default))
        .catch(() => {
          if (!live || !takeHeldQuickSignup()) return;
          window.location.assign(
            buildSignupUrl({
              ...detail,
              unlockKey: detail.unlockKey || detail.context || 'free-account',
              redirectPath: detail.redirectPath || window.location.pathname,
            })
          );
        });
    };
    window.addEventListener(QUICK_SIGNUP_EVENT, onOpen);
    return () => {
      live = false;
      window.removeEventListener(QUICK_SIGNUP_EVENT, onOpen);
    };
  }, [Sheet]);

  return Sheet ? <Sheet /> : null;
}
