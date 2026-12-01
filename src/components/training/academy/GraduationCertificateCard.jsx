/**
 * GraduationCertificateCard.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Verifiable Zero-to-Hero Poker Academy Graduate Certificate with copyable
 * verification URL (/hub/training/academy/verify/[code]) and direct graduation
 * bridges into Smarter.Poker's 107 GTO Training Games & Club Arena.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { Award, Check, Copy, ExternalLink, ShieldCheck, Trophy } from 'lucide-react';
import { GOAL_TRACKS } from '../../../content/academy/curriculum';

export default function GraduationCertificateCard({ certificate }) {
  const [copied, setCopied] = useState(false);

  if (!certificate?.code) return null;

  const verifyPath = `/hub/training/academy/verify/${certificate.code}`;
  const track = GOAL_TRACKS.find((t) => t.id === certificate.goalTrack) || GOAL_TRACKS[0];
  const gradDate = certificate.graduatedAt
    ? new Date(certificate.graduatedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Verified';

  async function copyLink() {
    try {
      const url = `${window.location.origin}${verifyPath}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      style={{
        padding: '24px 24px',
        borderRadius: 18,
        background:
          'linear-gradient(135deg, rgba(250, 204, 21, 0.14) 0%, rgba(11, 18, 32, 0.98) 50%, rgba(0, 212, 255, 0.14) 100%)',
        border: '2px solid rgba(250, 204, 21, 0.48)',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.4)',
        color: '#F8FAFC',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#FACC15', fontWeight: 800, fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          <Trophy size={16} aria-hidden="true" />
          <span>Smarter.Poker Training Academy · Official Certificate</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#4ADE80', fontWeight: 700 }}>
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Verified ID: {certificate.code}</span>
        </div>
      </div>

      <h2 style={{ margin: '0 0 6px', fontSize: 'clamp(22px, 3vw, 28px)', fontWeight: 900 }}>
        {certificate.recipientName}
      </h2>
      <p style={{ margin: '0 0 16px', fontSize: 14, color: '#CBD5E1', lineHeight: 1.55 }}>
        Has successfully completed all 5 Phases, 20 Courses, and the Day 30 Graduation Capstone of the{' '}
        <strong>Zero-To-Hero Poker Academy</strong> (Rules, Lingo, TDA Casino Etiquette, Preflop &amp; Poker Math, Postflop Tactics, Exploits &amp; Mindset).
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 18 }}>
        <div style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>GRADUATED</div>
          <strong style={{ fontSize: 13.5 }}>{gradDate}</strong>
        </div>
        {certificate.capstoneScorePct != null && (
          <div style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
            <div style={{ fontSize: 11, color: '#94A3B8' }}>CAPSTONE SCORE</div>
            <strong style={{ fontSize: 13.5, color: '#4ADE80' }}>{certificate.capstoneScorePct}%</strong>
          </div>
        )}
        <div style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>GOAL TRACK</div>
          <strong style={{ fontSize: 13.5, color: '#00D4FF' }}>{track.name}</strong>
        </div>
        <div style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>BADGES EARNED</div>
          <strong style={{ fontSize: 13.5, color: '#FACC15' }}>{(certificate.badgesEarned || []).length} Badges</strong>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <button
          type="button"
          onClick={copyLink}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 10,
            border: '1px solid rgba(250, 204, 21, 0.45)',
            background: 'rgba(250, 204, 21, 0.14)',
            color: '#FEF08A',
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
        </button>

        <Link
          href={verifyPath}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 10,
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
        </Link>

        <Link
          href={`/hub/training?autoLaunch=${track.recommendedGames[0] || 'cash-001'}`}
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 10,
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
          <span>Launch First GTO Drill</span>
          <ExternalLink size={14} aria-hidden="true" />
        </Link>

        <Link
          href="/hub/club-arena"
          style={{
            minHeight: 44,
            padding: '0 16px',
            borderRadius: 10,
            border: '1px solid rgba(74, 222, 128, 0.4)',
            background: 'rgba(74, 222, 128, 0.12)',
            color: '#86EFAC',
            fontWeight: 700,
            fontSize: 13,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span>Play Practice Table In Club Arena</span>
        </Link>
      </div>
    </div>
  );
}
