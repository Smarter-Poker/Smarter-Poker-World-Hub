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
 * venue_type='home_game' (ck_poker_venues_not_home_game refuses it) and must
 * NEVER call /api/commander/home-games/groups directly. It opens the listing
 * form, which is free and needs only a player account.
 */
import React from 'react';
import Link from 'next/link';
import { PokerNearMeConsoleIcon } from './PokerNearMeConsole';
import { HOME_GAME_CREATE, HOME_GAME_OFFER } from '../../lib/home-games/signupIntent.mjs';
import styles from './PokerNearMeHomeGameConsole.module.css';

const HOME_GAME_BENEFITS = [
  { icon: 'calendar', text: 'Set Your Schedule, One-Off Or Recurring' },
  { icon: 'community', text: 'Manage RSVPs, Waitlists, And Attendance' },
  { icon: 'saved', text: 'Private Or Public, You Control Who Can Join' },
  { icon: 'search', text: 'Free Public Listing On Poker Near Me' },
];

export default function CreateHomeGame({ onCancel }) {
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
          Listing, Hosting And Joining A Home Game Are Free.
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

        <div className={`hg-cta-actions ${styles.actionGroup}`}>
          <Link href={HOME_GAME_CREATE + '?from=poker_near_me'} prefetch={false}
            className={`hg-cta-primary ${styles.paintedAction} ${styles.paintedActionPrimary}`}>
            List Your Home Game
          </Link>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className={`hg-cta-secondary ${styles.paintedAction}`}
            >
              Maybe Later
            </button>
          )}
        </div>

        <p className={`hg-cta-fineprint ${styles.finePrint}`}>
          You Only Need A Free Player Account.
        </p>
      </div>
    </section>
  );
}
