/**
 * AcademyContinueHubCard.jsx
 * ===========================================================================
 * Lightweight, client-only (#SmarterDesign) resume bar for World Hub home
 * (`pages/hub/index.js`), dynamically loaded with `{ ssr: false }`.
 *
 * - Reads locally cached Academy resume state after mount (zero network calls).
 * - Renders `null` (zero DOM, zero height) for fresh/default visitors,
 *   graduates, or anyone who dismissed the bar.
 * - Sits cleanly in the safe top band below UniversalHeader (below
 *   WelcomePackageNudge and HamburgerMenu z-index).
 * ===========================================================================
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, X } from 'lucide-react';
import { dismissHubResume, readHubResumeState } from '../../../lib/academy/hubResumeState.mjs';

export default function AcademyContinueHubCard({ userId = null, suppressed = false }) {
  const [resume, setResume] = useState(null);

  useEffect(() => {
    if (suppressed) {
      setResume(null);
      return undefined;
    }
    const sync = () => {
      setResume(readHubResumeState({ userId }));
    };
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [userId, suppressed]);

  if (suppressed || !resume) return null;

  const handleDismiss = () => {
    dismissHubResume(resume.scopeKey, resume.lessonId);
    setResume(null);
  };

  return (
    <aside
      aria-label="Continue Poker Academy"
      data-academy-hub-resume={resume.mode}
      style={styles.wrap}
    >
      <div style={styles.bar}>
        <div style={styles.summary}>
          <span style={styles.icon} aria-hidden="true">
            <BookOpen size={16} strokeWidth={2.2} />
          </span>
          <span style={styles.copy}>{resume.label}</span>
        </div>

        <div style={styles.actions}>
          <Link href={resume.href} prefetch={false} style={styles.cta}>
            <span>{resume.ctaLabel}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss Poker Academy Resume Card"
            style={styles.close}
          >
            <X size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}

const styles = {
  wrap: {
    position: 'fixed',
    top: '54px',
    left: '12px',
    right: '12px',
    zIndex: 8900,
    display: 'flex',
    justifyContent: 'center',
    pointerEvents: 'none',
    fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  bar: {
    pointerEvents: 'auto',
    width: '100%',
    maxWidth: '520px',
    boxSizing: 'border-box',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    padding: '6px 8px 6px 10px',
    borderRadius: 8,
    background: 'linear-gradient(180deg, rgba(16, 37, 54, 0.96) 0%, rgba(6, 16, 31, 0.98) 100%)',
    border: '1px solid rgba(56, 189, 248, 0.5)',
    boxShadow: '0 8px 24px rgba(2, 9, 20, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
    color: '#F8FAFC',
  },
  summary: {
    flex: '1 1 180px',
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  icon: {
    width: '28px',
    height: '28px',
    borderRadius: 6,
    background: 'rgba(0, 212, 255, 0.14)',
    border: '1px solid rgba(56, 189, 248, 0.42)',
    color: '#38BDF8',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: {
    fontSize: 13,
    fontWeight: 700,
    lineHeight: 1.3,
    color: '#F8FAFC',
    overflowWrap: 'anywhere',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    flexShrink: 0,
  },
  cta: {
    minHeight: 44,
    padding: '0 12px',
    borderRadius: 6,
    background: 'linear-gradient(180deg, #0E67C8 0%, #084196 100%)',
    border: '1px solid rgba(158, 227, 255, 0.72)',
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 800,
    textDecoration: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  },
  close: {
    minWidth: 44,
    minHeight: 44,
    padding: 0,
    borderRadius: 6,
    background: 'rgba(255, 255, 255, 0.04)',
    border: '1px solid rgba(148, 163, 184, 0.35)',
    color: '#CBD5E1',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
  },
};
