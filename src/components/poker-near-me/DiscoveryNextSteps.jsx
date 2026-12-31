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

/**
 * Shown in place of an empty list while the player has not chosen an area.
 *
 * Every Poker Near Me list is limited to an area, so with none chosen it is
 * empty by rule. That is not "No Venues Found": the directory held 520 rooms
 * while a first-time visitor was told none matched (2026-12-30).
 */
export function ChooseAreaPrompt({ what, manual, onChoose }) {
  return (
    <div className="empty-state" data-testid="pnm-choose-area" role="status">
      <p>Choose An Area To See {what}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 12 }}>
        <button type="button" onClick={onChoose} style={{ minHeight: 44 }}>
          {manual ? 'Enter ZIP Or Drop A Pin' : 'Use My Location'}
        </button>
        <Link
          href="/hub/poker-near-me/in"
          style={{
            minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 16px',
            borderRadius: 8, border: '1px solid #38bdf8', background: '#0369a1',
            color: '#ffffff', fontWeight: 700, fontSize: 13, textDecoration: 'none',
          }}
        >
          Browse By State
        </Link>
      </div>
    </div>
  );
}
