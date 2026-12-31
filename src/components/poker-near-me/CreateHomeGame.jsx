/**
 * CreateHomeGame — PNM-lobby CTA card that launches the Club Commander
 * home-game registration wizard.
 *
 * ARCHITECTURE NOTE: Creating a home game requires going through the
 * Club Commander activation flow (at /commander/register). The wizard
 * creates the venue_owner role, the commander_subscription, and the
 * poker_venues row; after completing it, the user lands on
 * /hub/commander/home-games/create to enter home-game-specific details
 * (stakes, schedule, visibility, etc.). That final form then POSTs to
 * /api/commander/home-games/groups which auto-creates the linked
 * social_pages row via trg_autocreate_home_group_social_page.
 *
 * IMPORTANT: This component must NEVER insert into poker_venues with
 * venue_type='home_game', and must NEVER call /api/commander/home-games/groups
 * directly. The DB-level `ck_poker_venues_not_home_game` check constraint
 * will reject the former; the latter bypasses Club Commander activation
 * and is inconsistent with the rest of the system. Route users through
 * the wizard — that is the canonical path.
 */
import React, { useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { getAuthUser, getAccessToken } from '../../lib/authUtils';
import { resolveCommanderHref } from '../../lib/commander/openClubCommander';
import { PokerNearMeConsoleIcon } from './PokerNearMeConsole';
import { checkCommanderAccess, HOME_GAME_OFFER } from '../../lib/home-games/signupIntent.mjs';
import styles from './PokerNearMeHomeGameConsole.module.css';

const WIZARD_PATH = '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate';

const HOME_GAME_BENEFITS = [
  { icon: 'calendar', text: 'Set Your Schedule, One-Off Or Recurring' },
  { icon: 'community', text: 'Manage RSVPs, Waitlists, And Attendance' },
  { icon: 'saved', text: 'Private Or Public, You Control Who Can Join' },
  { icon: 'search', text: 'Free Public Listing On Poker Near Me' },
];

export default function CreateHomeGame({ onCancel }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);

  const [error,setError]=useState('');
  const inFlight=useRef(false);
  const handleStart = async () => {
    if(inFlight.current) return;
    inFlight.current=true;
    setChecking(true);
    setError('');
    try {
      const user=getAuthUser();
      const token=getAccessToken();
      if (!!user !== !!token) throw Error();
      const access=await checkCommanderAccess(token);
      if(access===null || token!==getAccessToken() || user?.id!==getAuthUser()?.id) throw Error();
      if(access) {
        await router.push('/hub/commander/home-games/create');
        return;
      }
      window.location.href = resolveCommanderHref(WIZARD_PATH);
    } catch {
      setError('Could Not Verify Host Access. Check Your Sign-In And Try Again.');
    } finally {
      inFlight.current=false;
      setChecking(false);
    }
  };

  return (
    <section
      className={`pnm-create-home-game-cta ${styles.createHomeGame}`}
      aria-labelledby="pnm-create-home-game-title"
    >
      <div className={`hg-cta-inner ${styles.createHomeGameInner}`}>
        <PokerNearMeConsoleIcon name="home" className={`hg-cta-icon ${styles.heroIcon}`} />

        <h3 id="pnm-create-home-game-title" className={`hg-cta-title ${styles.createTitle}`}>
          List Your Home Game On Poker Near Me
        </h3>
        <p className={`hg-cta-subtitle ${styles.copy}`}>
          Listing Your Game Needs A Club Commander Home Game Plan. Players Join Free.
          <strong className={styles.hostOffer}>{HOME_GAME_OFFER}</strong>
        </p>

        <ul className={`hg-cta-bullets ${styles.benefitList}`}>
          {HOME_GAME_BENEFITS.map(({ icon, text }) => (
            <li key={text} className={styles.benefitRow}>
              <PokerNearMeConsoleIcon name={icon} className={`hg-cta-bullet-icon ${styles.benefitIcon}`} />
              <span>{text}</span>
            </li>
          ))}
        </ul>

        {error && <p role="alert">{error}</p>}
        <div className={`hg-cta-actions ${styles.actionGroup}`} aria-busy={checking}>
          <button
            type="button"
            onClick={handleStart}
            disabled={checking}
            className={`hg-cta-primary ${styles.paintedAction} ${styles.paintedActionPrimary}`}
          >
            <span aria-live="polite">{checking ? 'Checking Status' : 'Check Hosting Options'}</span>
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={checking}
              className={`hg-cta-secondary ${styles.paintedAction}`}
            >
              Maybe Later
            </button>
          )}
        </div>

        <p className={`hg-cta-fineprint ${styles.finePrint}`}>
          Existing Hosts Can Continue With Their Current Account.
        </p>
      </div>
    </section>
  );
}
