import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import styles from './BackToClubLink.module.css';

const KEY = 'sp-back-to-club';
const CLUB = /^[A-Za-z0-9-]{1,64}$/;

/**
 * A player who tapped an ad in a club lobby arrives with ?backToClub=<club>.
 * This is the way back. It stays for the visit, until it is used or closed.
 */
export default function BackToClubLink() {
  const router = useRouter();
  const [club, setClub] = useState(null);

  useEffect(() => {
    if (!router.isReady) return;
    const { backToClub, ...query } = router.query;
    if (backToClub === undefined) {
      try {
        const kept = window.sessionStorage.getItem(KEY);
        if (kept && CLUB.test(kept)) setClub(kept);
      } catch { /* Storage is off: the address carried it, or nothing did. */ }
      return;
    }
    if (typeof backToClub === 'string' && CLUB.test(backToClub)) {
      setClub(backToClub);
      try { window.sessionStorage.setItem(KEY, backToClub); } catch { /* As above. */ }
    }
    // Out of the address, so a copied link does not carry this player's club.
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false }).catch(() => {});
  }, [router.isReady, router.query.backToClub]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!club) return null;
  const forget = () => {
    try { window.sessionStorage.removeItem(KEY); } catch { /* As above. */ }
  };
  return (
    <aside className={styles.dock} aria-label="Return To Your Club">
      <a className={styles.link} href={`/hub/club-arena/clubs/${club}`} onClick={forget}>
        Back To Your Club
      </a>
      <button
        type="button"
        className={styles.close}
        aria-label="Close Return To Your Club"
        onClick={() => { forget(); setClub(null); }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  );
}
