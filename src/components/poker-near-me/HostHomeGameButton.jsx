import React from 'react';
import Link from 'next/link';
import { PokerNearMeConsoleIcon } from './PokerNearMeConsole';
import { HOME_GAME_CREATE, HOME_GAME_OFFER } from '../../lib/home-games/signupIntent.mjs';
import styles from './PokerNearMeHomeGameConsole.module.css';

/** Hosting is free, so this opens the listing form itself. */
export default function HostHomeGameButton({ className }) {
  return (
    <Link href={HOME_GAME_CREATE + '?from=poker_near_me'} prefetch={false}
      className={`${className || 'hg-host-btn'} ${styles.paintedAction} ${styles.paintedActionPrimary} ${styles.hostAction}`}>
      <PokerNearMeConsoleIcon name="home" className={styles.actionIcon} />
      <span>Host A Home Game<small className={styles.hostOffer}>{HOME_GAME_OFFER}</small></span>
    </Link>
  );
}
