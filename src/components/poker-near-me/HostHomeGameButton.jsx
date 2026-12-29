import React, { useRef, useState } from 'react';
import { getAuthUser, getAccessToken } from '../../lib/authUtils';
import { resolveCommanderHref } from '../../lib/commander/openClubCommander';
import { PokerNearMeConsoleIcon } from './PokerNearMeConsole';
import { checkCommanderAccess, HOME_GAME_OFFER } from '../../lib/home-games/signupIntent.mjs';
import styles from './PokerNearMeHomeGameConsole.module.css';

const WIZARD_PATH = '/commander/register?tier=home_game&from=poker_near_me&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate';

export default function HostHomeGameButton({ className }) {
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
        window.location.href = '/hub/commander/home-games/create';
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
    <>
    <button
      type="button"
      className={`${className || 'hg-host-btn'} ${styles.paintedAction} ${styles.paintedActionPrimary} ${styles.hostAction}`}
      onClick={handleStart}
      disabled={checking}
      aria-busy={checking}
    >
      <PokerNearMeConsoleIcon name={checking ? 'info' : 'home'} className={styles.actionIcon} />
      <span aria-live="polite">{checking ? 'Checking Status' : 'Host A Home Game'}<small className={styles.hostOffer}>{HOME_GAME_OFFER}</small></span>
    </button>
    {error && <p role="alert">{error}</p>}
    </>
  );
}
