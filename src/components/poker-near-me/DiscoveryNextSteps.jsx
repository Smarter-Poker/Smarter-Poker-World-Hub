/**
 * DiscoveryNextSteps: a dead end in Poker Near Me becomes a next step
 * (discovery item 5). Shown where there is no live game or tournament nearby
 * and before a trip. Every link is an existing page that answers 200 directly
 * (discoverySearch.NEXT_STEP_ROUTES; never a redirecting URL).
 */
import React from 'react';
import Link from 'next/link';
import { nextStepLinks } from '../../lib/poker-near-me/discoverySearch.mjs';
import styles from './PlayerPlanningPanel.module.css';

export default function DiscoveryNextSteps({ kind = 'cash', context = 'empty', title }) {
  const links = nextStepLinks({ kind, context });
  const heading = title || (context === 'trip' ? 'Before You Go' : 'Nothing Nearby Yet? Keep Playing');
  return (
    <nav className={styles.body} aria-label={heading} data-pnm-next-steps={context}>
      <p className={styles.copy}><strong>{heading}</strong></p>
      <div className={styles.actions}>
        {links.map((link) =>
          link.href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(link.href) ? (
            <a key={link.href} href={link.href} className={styles.button}>
              {link.label}
            </a>
          ) : (
            <Link key={link.href} href={link.href} className={styles.button} prefetch={false}>
              {link.label}
            </Link>
          )
        )}
      </div>
    </nav>
  );
}
