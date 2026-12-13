/**
 * GraduationCertificateCard.jsx
 * ===========================================================================
 * Verifiable Zero-To-Hero Poker Academy Graduate Certificate with copyable
 * verification URL (/hub/training/academy/verify/[code]), Print Diploma
 * support, and direct graduation bridges into Smarter.Poker's reviewed
 * Training Games & Club Arena.
 *
 * Shows the graduate's capstone score, perfect exams, courses passed and
 * Academy Diamonds earned (all read on the server by
 * certificateDetails.server.mjs) and a one-tap Share Certificate button:
 * Web Share API first, then a copied link (shareUtils.shareOrCopy).
 * ===========================================================================
 */

import { reviewedGameId } from '../../../lib/training/trainingReviewCoverage.mjs';
import React, { useState } from 'react';
import Link from 'next/link';
import { Award, Check, Copy, ExternalLink, Printer, Share2, ShieldCheck, Trophy } from 'lucide-react';
import { GOAL_TRACKS } from '../../../content/academy/curriculum';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { copyAcademyText, shareOrCopy } from '../../../lib/academy/shareUtils';
import { buildCertificateSharePayload, buildShareLinkPayload, publicCertificateStats } from '../../../lib/academy/certificateStats.mjs';
import { authedFetch } from '../../../lib/authUtils';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import PlayLimitsFirstLink from './PlayLimitsFirstLink';
import {
  buildDiamondArenaFirstTwentyHref,
  prepareClubArenaGraduationHandoff,
} from '../../../lib/academy/graduationHandoff.mjs';

const DIPLOMA_PRINT_CSS = `
@media print {
  body * {
    visibility: hidden !important;
  }
  .sp-academy-diploma-card,
  .sp-academy-diploma-card * {
    visibility: visible !important;
  }
  .sp-academy-diploma-card {
    position: fixed !important;
    inset: 24px !important;
    background: #FFFFFF !important;
    color: #0F172A !important;
    border: 3px solid #0B1220 !important;
    box-shadow: none !important;
    padding: 32px !important;
  }
  .sp-academy-diploma-card * {
    color: #0F172A !important;
    background: transparent !important;
    border-color: #CBD5E1 !important;
  }
  .sp-academy-diploma-actions {
    display: none !important;
  }
}
`;

export default function GraduationCertificateCard({
  certificate,
  publicReadOnlyView = false,
  showStandaloneActions = true,
  // True once the graduate has saved Play Within Your Limits (progress.playLimits).
  // Until then the first-twenty-hands link is the limits page.
  limitsSaved = false,
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [shareState, setShareState] = useState('');
  // Share link chooser (2026-12-11): the graduate picks the name printed on
  // the public share page, or none (certificateShare.server.mjs).
  const [shareOpen, setShareOpen] = useState(false);
  const [shareName, setShareName] = useState(certificate?.recipientName || '');
  const [hideName, setHideName] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme('NLH');

  if (!certificate?.code) return null;

  const stats = publicCertificateStats(certificate);

  const verifyPath = `/hub/training/academy/verify/${certificate.code}`;
  const track = GOAL_TRACKS.find((t) => t.id === certificate.goalTrack) || GOAL_TRACKS[0];
  const firstDrill = track.recommendedGames.find(reviewedGameId);
  const firstTwentyHref = buildDiamondArenaFirstTwentyHref({
    goalTrack: track.id,
    certificateCode: certificate.code,
  });
  const gradDate = certificate.graduatedAt
    ? new Date(certificate.graduatedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Verified';

  async function copyLink() {
    const url = `${window.location.origin}${verifyPath}`;
    const result = await copyAcademyText(url);
    setCopied(result.ok);
    setCopyError(result.ok ? '' : 'Open Verify Certificate To Select And Copy The Link.');
    if (result.ok) setTimeout(() => setCopied(false), 2200);
  }

  async function createShareLinkPayload() {
    try {
      const res = await authedFetch('/api/training/academy/certificate-share', {
        method: 'POST',
        body: JSON.stringify({ displayName: hideName ? '' : shareName }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success || typeof body.url !== 'string') return null;
      return buildShareLinkPayload(body.url, body.view);
    } catch {
      return null;
    }
  }

  async function shareCertificate() {
    const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://smarter.poker';
    setShareBusy(true);
    // The share page shows only the chosen name. If the link cannot be made,
    // the verify link is shared instead, but only when the graduate kept
    // their profile name: the verify page prints the profile name and the
    // certificate code, so it is never shared for someone who hid their name
    // or typed a different one.
    const keptProfileName = !hideName && shareName.trim() === String(certificate.recipientName || '').trim();
    const payload = (await createShareLinkPayload()) || (keptProfileName ? buildCertificateSharePayload(certificate, origin) : null);
    setShareBusy(false);
    if (!payload) {
      setShareState('');
      setCopyError('Your Share Link Could Not Be Made. Please Try Again In A Moment.');
      return;
    }
    const result = await shareOrCopy(payload);
    if (result?.cancelled) return;
    if (result?.ok) {
      setShareState(result.method === 'native' ? 'shared' : 'copied');
      setCopyError('');
      setTimeout(() => setShareState(''), 2400);
    } else {
      setShareState('');
      setCopyError('Open Verify Certificate To Select And Copy The Link.');
    }
  }

  function handlePrintDiploma() {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  return (
    <div
      className="sp-academy-diploma-card"
      style={{
        padding: '24px 24px',
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(56, 189, 248, 0.14) 0%, rgba(11, 18, 32, 0.98) 50%, rgba(0, 212, 255, 0.14) 100%)',
        border: '2px solid rgba(56, 189, 248, 0.48)',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.4)',
        color: '#F8FAFC',
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: DIPLOMA_PRINT_CSS }} />

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#38BDF8', fontWeight: 800, fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          <Trophy size={16} aria-hidden="true" />
          <span>Smarter.Poker Training Academy · Official Certificate</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#74dfff', fontWeight: 700 }}>
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Verified ID: <span data-preserve-case="true">{certificate.code}</span></span>
        </div>
      </div>

      <h2 data-user-content="true" style={{ margin: '0 0 6px', fontSize: 'clamp(22px, 3vw, 28px)', fontWeight: 900 }}>
        {certificate.recipientName}
      </h2>
      <p style={{ margin: '0 0 16px', fontSize: 14, color: '#CBD5E1', lineHeight: 1.55 }}>
        Has Successfully Completed All 5 Phases, 20 Courses, And The Day 30 Graduation Capstone Of The{' '}
        <strong>Zero-To-Hero Poker Academy</strong> (Rules, Lingo, TDA Casino Etiquette, Preflop &amp; Poker Math, Postflop Tactics, Exploits &amp; Mindset).
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 10, marginBottom: 18 }}>
        <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>GRADUATED</div>
          <strong style={{ fontSize: 13.5 }}>{gradDate}</strong>
        </div>
        {stats.capstoneScorePct != null && (
          <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
            <div style={{ fontSize: 12, color: '#CBD5E1' }}>CAPSTONE SCORE</div>
            <strong style={{ fontSize: 13.5, color: '#74dfff' }}>{stats.capstoneScorePct}%</strong>
          </div>
        )}
        <div data-certificate-stat="courses" style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>COURSES PASSED</div>
          <strong style={{ fontSize: 13.5, color: '#00D4FF' }}>{countLabel(stats.coursesPassedCount, 'Course')}</strong>
        </div>
        <div data-certificate-stat="perfect" style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>PERFECT EXAMS</div>
          <strong style={{ fontSize: 13.5, color: '#74dfff' }}>{countLabel(stats.perfectExamCount, 'Perfect Exam')}</strong>
        </div>
        <div data-certificate-stat="diamonds" style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>ACADEMY DIAMONDS</div>
          <strong style={{ fontSize: 13.5, color: '#38BDF8' }}>{countLabel(stats.academyDiamondsEarned, 'Diamond')} Earned</strong>
        </div>
        <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>GOAL TRACK</div>
          <strong style={{ fontSize: 13.5, color: '#00D4FF' }}>{track.name}</strong>
        </div>
        <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>BADGES EARNED</div>
          <strong style={{ fontSize: 13.5, color: '#38BDF8' }}>
            {countLabel((certificate.badgesEarned || []).length, 'Badge')}
          </strong>
        </div>
      </div>

      <div className="sp-academy-diploma-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {showStandaloneActions && <button
          type="button"
          onClick={() => setShareOpen((open) => !open)}
          aria-expanded={shareOpen}
          aria-controls="academy-certificate-share-chooser"
          data-one-tap-share="true"
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 8,
            border: 'none',
            background: '#38BDF8',
            color: '#06101F',
            fontWeight: 800,
            fontSize: 13,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {shareState ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
          <span>{shareState === 'shared' ? 'Certificate Shared' : shareState === 'copied' ? 'Certificate Link Copied' : 'Share Certificate'}</span>
        </button>}

        {showStandaloneActions && <button
          type="button"
          onClick={handlePrintDiploma}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 8,
            border: '1px solid rgba(0, 212, 255, 0.45)',
            background: 'rgba(0, 212, 255, 0.14)',
            color: '#BAE6FD',
            fontWeight: 800,
            fontSize: 13,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Printer size={15} aria-hidden="true" />
          <span>Print Diploma</span>
        </button>}

        {showStandaloneActions && <button
          type="button"
          onClick={copyLink}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 8,
            border: '1px solid rgba(56, 189, 248, 0.45)',
            background: 'rgba(56, 189, 248, 0.14)',
            color: '#BAE6FD',
            fontWeight: 800,
            fontSize: 13,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          <span>{copied ? 'Verification Link Copied' : 'Copy Verification Link'}</span>
        </button>}
        {copyError && !shareOpen && <span role="status">{copyError}</span>}

        {showStandaloneActions && <Link
          href={verifyPath}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 8,
            border: '1px solid rgba(148,163,184,0.3)',
            background: 'rgba(255,255,255,0.05)',
            color: '#E2E8F0',
            fontWeight: 700,
            fontSize: 13,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Award size={15} aria-hidden="true" />
          <span>Public Certificate Page</span>
        </Link>}

        {showStandaloneActions && (
          <a
            href={`https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=${encodeURIComponent('Zero-To-Hero Poker Academy Graduate Certificate')}&organizationName=${encodeURIComponent('Smarter.Poker')}&certUrl=${encodeURIComponent(`https://smarter.poker${verifyPath}`)}&certId=${encodeURIComponent(String(certificate.code || certificate.verificationCode || ''))}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 8,
              border: '1px solid rgba(56, 189, 248, 0.5)',
              background: 'rgba(14, 116, 144, 0.22)',
              color: '#E0F2FE',
              fontWeight: 800,
              fontSize: 13,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Add To LinkedIn Profile</span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        )}

        {showStandaloneActions && (
          <a
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent('I Just Graduated From The Free 100-Lesson Smarter.Poker Zero-To-Hero Poker Academy! Verify My Diploma Or Take The Course Free:')}&url=${encodeURIComponent(`https://smarter.poker${verifyPath}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.32)',
              background: 'rgba(255,255,255,0.05)',
              color: '#E2E8F0',
              fontWeight: 700,
              fontSize: 13,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Share On X</span>
          </a>
        )}

        {showStandaloneActions && (
          <a
            href={`https://www.reddit.com/submit?url=${encodeURIComponent(`https://smarter.poker${verifyPath}`)}&title=${encodeURIComponent('Graduated From The Free 100-Lesson Smarter.Poker Zero-To-Hero Poker Academy')}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.32)',
              background: 'rgba(255,255,255,0.05)',
              color: '#E2E8F0',
              fontWeight: 700,
              fontSize: 13,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Share To Reddit</span>
          </a>
        )}

        {firstDrill && <Link
          href={`/hub/training?autoLaunch=${firstDrill}`}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 8,
            background: '#00D4FF',
            color: '#06101F',
            fontWeight: 800,
            fontSize: 13,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span>Launch First Drill</span>
          <ExternalLink size={14} aria-hidden="true" />
        </Link>}

        {showStandaloneActions && (publicReadOnlyView ? (
          <Link
            href="/hub/poker-academy"
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 8,
              border: '1px solid rgba(116, 223, 255, 0.45)',
              background: 'rgba(116, 223, 255, 0.14)',
              color: '#86daff',
              fontWeight: 800,
              fontSize: 13,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Start Your Own Free Zero-To-Hero Course</span>
            <ExternalLink size={14} aria-hidden="true" />
          </Link>
        ) : !limitsSaved ? (
          <PlayLimitsFirstLink />
        ) : (
          <a
            href={firstTwentyHref}
            onClick={() =>
              prepareClubArenaGraduationHandoff({
                certificate: { ...certificate, goalTrack: track.id },
                prefs,
                arenaTheme,
              })
            }
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 8,
              border: '1px solid rgba(116, 223, 255, 0.45)',
              background: 'rgba(116, 223, 255, 0.14)',
              color: '#86daff',
              fontWeight: 800,
              fontSize: 13,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Start First 20 Hands In Club Arena</span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        ))}
      </div>

      {showStandaloneActions && shareOpen && (
        <section
          id="academy-certificate-share-chooser"
          className="sp-academy-diploma-actions"
          aria-label="Share Your Certificate"
          data-certificate-share-chooser=""
          style={{
            display: 'grid',
            gap: 10,
            marginTop: 12,
            padding: 14,
            borderRadius: 8,
            background: 'linear-gradient(180deg, rgba(13, 20, 30, 0.96), rgba(7, 11, 18, 0.96))',
            border: '1px solid rgba(160, 190, 220, 0.28)',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          }}
        >
          <strong style={{ fontSize: 15, color: '#F8FAFC' }}>Share Your Certificate</strong>
          <span style={{ fontSize: 13, color: '#CBD5E1' }}>
            The Shared Page Shows Your Graduation Date, Your Scores And Only The Name You Choose Here. It Never Shows Your Account Or Certificate Code.
          </span>
          <label htmlFor="academy-share-name" style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>Name On The Shared Certificate</label>
          <input
            id="academy-share-name"
            type="text"
            value={shareName}
            maxLength={40}
            disabled={hideName}
            autoComplete="nickname"
            onChange={(event) => setShareName(event.target.value)}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 8,
              border: '1px solid rgba(126, 200, 255, 0.35)',
              background: 'rgba(4, 8, 14, 0.9)',
              color: '#F8FAFC',
              fontSize: 15,
              opacity: hideName ? 0.5 : 1,
            }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#E2E8F0', minHeight: 44 }}>
            <input type="checkbox" checked={hideName} onChange={(event) => setHideName(event.target.checked)} style={{ width: 20, height: 20 }} />
            Do Not Show A Name
          </label>
          <button
            type="button"
            onClick={shareCertificate}
            disabled={shareBusy}
            data-certificate-share-confirm=""
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 8,
              border: 'none',
              background: '#38BDF8',
              color: '#06101F',
              fontWeight: 800,
              fontSize: 13,
              cursor: shareBusy ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              justifySelf: 'start',
            }}
          >
            {shareState ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
            <span>{shareBusy ? 'Making Your Link' : shareState === 'shared' ? 'Certificate Shared' : shareState === 'copied' ? 'Certificate Link Copied' : 'Share My Certificate'}</span>
          </button>
          {copyError && <span role="status" style={{ fontSize: 13, color: '#E2E8F0' }}>{copyError}</span>}
        </section>
      )}
    </div>
  );
}
