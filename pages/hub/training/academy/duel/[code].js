/**
 * ZERO-TO-HERO POKER ACADEMY - DEDICATED SSR FRIEND DUEL CHALLENGE PAGE
 * ===========================================================================
 * Route: /hub/training/academy/duel/[code]
 *
 * Server-renders verified HMAC-SHA256 Friend Duel Challenge receipts so
 * social previews receive dynamic OG cards and challengers can accept and
 * play the exact same 5-hand seed in 1 click.
 * ===========================================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Gavel,
  Scale,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
} from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../../src/components/transitions/PageTransition';
import AcademyCourseNav from '../../../../../src/components/training/academy/AcademyCourseNav';
import { shareOrCopy } from '../../../../../src/lib/academy/shareUtils';
import { countLabel } from '../../../../../src/lib/format/countLabel.mjs';

const ChallengeFriendDuelCard = dynamic(
  () => import('../../../../../src/components/training/academy/ChallengeFriendDuelCard'),
  { ssr: false }
);

const DUEL_CODE_RE = /^SP-D-[A-Z0-9]{4,24}$/i;
const DUEL_SELECT_COLUMNS =
  'duel_code, creator_name, mode, seed, score, total, signature, rematch_count, best_challenger_score, best_challenger_name, created_at, updated_at';

export async function getServerSideProps({ params }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : '';
  if (!rawCode || !DUEL_CODE_RE.test(rawCode)) {
    return {
      props: {
        duel: null,
        duelCode: rawCode,
        notFoundReason: 'Invalid Duel Code Format. Expected A Code Starting With SP-D-.',
      },
    };
  }

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return {
        props: {
          duel: null,
          duelCode: rawCode,
          notFoundReason: 'Duel Verification Service Is Temporarily Unavailable.',
        },
      };
    }

    const [{ getServiceSupabase }, { verifyDuelSignature }] = await Promise.all([
      import('../../../../../src/lib/apiSupabase'),
      import('../../../../api/training/academy/duel'),
    ]);

    const supabaseAdmin = getServiceSupabase();
    const { data: row, error } = await supabaseAdmin
      .from('academy_duel_challenges')
      .select(DUEL_SELECT_COLUMNS)
      .eq('duel_code', rawCode)
      .maybeSingle();

    if (error) {
      console.warn('[AcademyDuelPage] SSR lookup error:', error.message || error.code);
      return {
        props: {
          duel: null,
          duelCode: rawCode,
          notFoundReason: 'Unable To Load This Duel Challenge Right Now.',
        },
      };
    }

    if (!row) {
      return {
        props: {
          duel: null,
          duelCode: rawCode,
          notFoundReason: 'No Signed Duel Challenge Was Found For This Code.',
        },
      };
    }

    const verified = verifyDuelSignature(row);

    return {
      props: {
        duelCode: row.duel_code,
        notFoundReason: null,
        duel: {
          duelCode: row.duel_code,
          creatorName: row.creator_name || 'Academy Challenger',
          mode: row.mode === 'floor' ? 'floor' : 'showdown',
          seed: row.seed,
          score: Number(row.score || 0),
          total: Number(row.total || 5),
          verified: Boolean(verified),
          rematchCount: Math.max(0, Number(row.rematch_count || 0)),
          bestChallengerScore:
            row.best_challenger_score !== null && row.best_challenger_score !== undefined
              ? Number(row.best_challenger_score)
              : null,
          bestChallengerName: row.best_challenger_name || null,
          createdAt: row.created_at || null,
        },
      },
    };
  } catch (err) {
    console.warn('[AcademyDuelPage] Unexpected SSR error:', err?.message || err);
    return {
      props: {
        duel: null,
        duelCode: rawCode,
        notFoundReason: 'Unable To Verify This Duel Challenge Right Now.',
      },
    };
  }
}

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AcademyDuelChallengePage({
  duel = null,
  duelCode = '',
  notFoundReason = null,
}) {
  const [playingDuel, setPlayingDuel] = useState(false);
  const [sharedLink, setSharedLink] = useState(false);
  const [shareMethod, setShareMethod] = useState('clipboard');
  const duelMountRef = useRef(null);

  useEffect(() => {
    setPlayingDuel(false);
    setSharedLink(false);
  }, [duelCode]);

  const modeLabel = duel?.mode === 'floor' ? 'TDA Floor Ruling' : 'Showdown Judge';
  const seoTitle = duel
    ? `Beat ${duel.creatorName}'s ${duel.score}/${duel.total} On Smarter.Poker Poker Academy`
    : '5-Hand Poker Duel Challenge - Smarter.Poker Poker Academy';
  const seoDescription = duel
    ? `${duel.creatorName} Scored ${duel.score}/${duel.total} In The Smarter.Poker ${modeLabel} Duel (Seed ${duel.seed}). Play The Exact Same ${countLabel(duel.total, 'Hand')} Free.`
    : 'Play A Deterministic 5-Hand Poker Duel On Smarter.Poker Zero-To-Hero Poker Academy.';

  const ogParams = new URLSearchParams();
  if (duel) {
    ogParams.set('duel', duel.duelCode);
    ogParams.set('creator', duel.creatorName);
    ogParams.set('score', String(duel.score));
    ogParams.set('total', String(duel.total));
    ogParams.set('mode', duel.mode);
    if (duel.seed) ogParams.set('seed', duel.seed);
  } else {
    ogParams.set('duel', duelCode || '1');
  }
  const ogImageUrl = `/api/og/academy-certificate?${ogParams.toString()}`;
  const canonicalPath = `/hub/training/academy/duel/${encodeURIComponent(duel?.duelCode || duelCode || '')}`;
  const canonicalFullUrl = `https://smarter.poker${canonicalPath}`;

  function handleAcceptChallenge() {
    setPlayingDuel(true);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try {
          duelMountRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch {
          // Ignore scroll errors in restricted viewports
        }
      }, 60);
    }
  }

  async function handleShareChallengeLink() {
    if (!duel || typeof window === 'undefined') return;
    const result = await shareOrCopy({
      title: `Beat ${duel.creatorName}'s ${duel.score}/${duel.total} Poker Duel`,
      text: `${duel.creatorName} Scored ${duel.score}/${duel.total} On The Smarter.Poker ${modeLabel} Duel (Seed ${duel.seed}). Can You Beat Their Score On The Exact Same ${countLabel(duel.total, 'Hand')}?`,
      url: canonicalFullUrl,
    });
    if (result?.cancelled) return;
    if (result?.ok) {
      setShareMethod(result.method || 'clipboard');
      setSharedLink(true);
      window.setTimeout(() => setSharedLink(false), 2600);
    }
  }

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        canonical={canonicalPath}
        ogImage={ogImageUrl}
      />

      <HubPageShell className="training" maxWidth={940} header={<UniversalHeader />}>
        <main id="main" style={S.main}>
          <AcademyCourseNav compact />
          <div style={S.topBar}>
            <Link href="/hub/training/academy" style={S.backLink}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back To Poker Academy</span>
            </Link>
            {duelCode && <span style={S.codePill}>{duelCode}</span>}
          </div>

          {!duel ? (
            <section style={S.recoveryCard} aria-label="Duel Not Found">
              <div style={S.recoveryHeader}>
                <AlertTriangle size={22} color="#38BDF8" aria-hidden="true" />
                <h1 style={S.recoveryTitle}>Duel Challenge Not Found</h1>
              </div>
              <p style={S.recoveryCopy}>
                {notFoundReason || 'This Signed Duel Link Could Not Be Verified.'}
              </p>
              <div style={S.actionsRow}>
                <Link href="/hub/training/academy?challenge=showdown" style={S.primaryBtnLink}>
                  <Swords size={16} aria-hidden="true" />
                  <span>Start A Fresh 5-Hand Duel</span>
                </Link>
                <Link href="/hub/training/academy" style={S.secondaryBtnLink}>
                  <span>Explore Poker Academy</span>
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* Verified HMAC Challenger Card */}
              <section style={S.heroCard} aria-label="Verified Friend Duel Challenge">
                <div style={S.badgeRow}>
                  <span style={duel.verified ? S.verifiedBadge : S.unverifiedBadge}>
                    {duel.verified ? (
                      <ShieldCheck size={14} aria-hidden="true" />
                    ) : (
                      <ShieldAlert size={14} aria-hidden="true" />
                    )}
                    <span>{duel.verified ? 'HMAC-SHA256 Verified Receipt' : 'Signature Unverified'}</span>
                  </span>
                  <span style={S.modeBadge}>
                    {duel.mode === 'floor' ? (
                      <Gavel size={14} aria-hidden="true" />
                    ) : (
                      <Scale size={14} aria-hidden="true" />
                    )}
                    <span>{modeLabel}</span>
                  </span>
                </div>

                <div style={S.heroContent}>
                  <div style={S.eyebrow}>5-HAND POKER DUEL CHALLENGE</div>
                  <h1 style={S.heroTitle}>
                    {`Beat ${duel.creatorName}'s ${duel.score}/${duel.total} Score`}
                  </h1>
                  <p style={S.heroDesc}>
                    Play The Exact Same Deterministic {countLabel(duel.total, 'Hand')} Seeded Under{' '}
                    <strong style={S.seedInline}>{duel.seed}</strong> And Post Your Rematch Score To The Leaderboard.
                  </p>
                </div>

                {/* Score & Metadata Strip */}
                <div style={S.metricsGrid}>
                  <div style={S.metricTile}>
                    <div style={S.metricLabel}>Creator</div>
                    <div style={S.metricValueCyan}>{duel.creatorName}</div>
                    {duel.createdAt && (
                      <div style={S.metricSub}>Issued {formatShortDate(duel.createdAt)}</div>
                    )}
                  </div>

                  <div style={S.metricTile}>
                    <div style={S.metricLabel}>Verified Score</div>
                    <div style={S.metricValueGreen}>
                      {duel.score} / {duel.total}
                    </div>
                    <div style={S.metricSub}>
                      {Math.round((duel.score / Math.max(1, duel.total)) * 100)}% Accuracy
                    </div>
                  </div>

                  <div style={S.metricTile}>
                    <div style={S.metricLabel}>Deterministic Seed</div>
                    <div style={S.metricValueMono}>{duel.seed}</div>
                    <div style={S.metricSub}>Code {duel.duelCode}</div>
                  </div>
                </div>

                {/* Rematch Leaderboard */}
                <div style={S.leaderboardBox} aria-label="Rematch Leaderboard">
                  <div style={S.leaderboardHead}>
                    <Trophy size={16} color="#4ADE80" aria-hidden="true" />
                    <strong style={S.leaderboardTitle}>Rematch Leaderboard</strong>
                  </div>
                  <div style={S.leaderboardStats}>
                    <div style={S.lbStat}>
                      <span style={S.lbLabel}>Rematches Played</span>
                      <span style={S.lbValue}>
                        {countLabel(duel.rematchCount, 'Rematch', 'Rematches')}
                      </span>
                    </div>
                    <div style={S.lbStat}>
                      <span style={S.lbLabel}>Best Challenger Score</span>
                      <span style={S.lbValueGreen}>
                        {duel.bestChallengerScore !== null
                          ? `${duel.bestChallengerScore}/${duel.total}${
                              duel.bestChallengerName ? ` (${duel.bestChallengerName})` : ''
                            }`
                          : 'Be The First Challenger'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Primary & Secondary Actions */}
                <div style={S.actionsRow}>
                  <button
                    type="button"
                    onClick={handleAcceptChallenge}
                    style={S.primaryBtn}
                  >
                    <Swords size={17} aria-hidden="true" />
                    <span>Accept Challenge &amp; Beat Their Score</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShareChallengeLink}
                    style={S.secondaryBtn}
                  >
                    {sharedLink ? (
                      <Check size={16} aria-hidden="true" />
                    ) : (
                      <Share2 size={16} aria-hidden="true" />
                    )}
                    <span>
                      {sharedLink
                        ? shareMethod === 'native'
                          ? 'Shared Challenge Link'
                          : 'Challenge Link Copied'
                        : 'Share Challenge Link'}
                    </span>
                  </button>

                  <Link href="/hub/training/academy" style={S.ghostBtnLink}>
                    <span>Visit Poker Academy</span>
                  </Link>
                </div>
              </section>

              {/* Interactive Pre-Loaded 5-Hand Duel Arena */}
              <div ref={duelMountRef}>
                {playingDuel && (
                  <section aria-label="Interactive Friend Duel Match">
                    <ChallengeFriendDuelCard
                      initialMode={duel.mode}
                      initialSeed={duel.seed}
                      inboundDuelCode={duel.duelCode}
                      onClose={() => setPlayingDuel(false)}
                    />
                  </section>
                )}
              </div>
            </>
          )}
        </main>
      </HubPageShell>
    </PageTransition>
  );
}

const S = {
  main: {
    padding: '24px 16px',
    paddingBottom: 'max(80px, env(safe-area-inset-bottom))',
    color: '#F8FAFC',
    display: 'grid',
    gap: 20,
  },
  topBar: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  backLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    color: '#94A3B8',
    fontWeight: 700,
    fontSize: 13,
    textDecoration: 'none',
    minHeight: 44,
  },
  codePill: {
    padding: '6px 12px',
    borderRadius: 4,
    background: 'rgba(0, 212, 255, 0.12)',
    border: '1px solid rgba(0, 212, 255, 0.35)',
    color: '#BAE6FD',
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.06em',
  },
  heroCard: {
    padding: 24,
    borderRadius: 8,
    background: 'linear-gradient(145deg, #06101F 0%, #0B1220 60%, #07192A 100%)',
    border: '1px solid rgba(0, 212, 255, 0.4)',
    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.35)',
    display: 'grid',
    gap: 20,
  },
  badgeRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  verifiedBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 10px',
    borderRadius: 4,
    background: 'rgba(74, 222, 128, 0.14)',
    border: '1px solid rgba(74, 222, 128, 0.5)',
    color: '#4ADE80',
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.04em',
  },
  unverifiedBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 10px',
    borderRadius: 4,
    background: 'rgba(56, 189, 248, 0.12)',
    border: '1px solid rgba(56, 189, 248, 0.45)',
    color: '#BAE6FD',
    fontSize: 12,
    fontWeight: 800,
  },
  modeBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 10px',
    borderRadius: 4,
    background: 'rgba(0, 212, 255, 0.12)',
    border: '1px solid rgba(0, 212, 255, 0.38)',
    color: '#00D4FF',
    fontSize: 12,
    fontWeight: 800,
  },
  heroContent: {
    display: 'grid',
    gap: 8,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.14em',
    color: '#38BDF8',
  },
  heroTitle: {
    margin: 0,
    fontSize: 'clamp(24px, 4vw, 36px)',
    fontWeight: 900,
    lineHeight: 1.12,
    color: '#F8FAFC',
  },
  heroDesc: {
    margin: 0,
    fontSize: 15,
    color: '#CBD5E1',
    lineHeight: 1.5,
  },
  seedInline: {
    color: '#00D4FF',
  },
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
    gap: 12,
  },
  metricTile: {
    padding: 14,
    borderRadius: 6,
    background: 'rgba(15, 23, 42, 0.85)',
    border: '1px solid rgba(56, 189, 248, 0.25)',
    display: 'grid',
    gap: 4,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#94A3B8',
  },
  metricValueCyan: {
    fontSize: 20,
    fontWeight: 900,
    color: '#00D4FF',
  },
  metricValueGreen: {
    fontSize: 22,
    fontWeight: 900,
    color: '#4ADE80',
    fontVariantNumeric: 'tabular-nums',
  },
  metricValueMono: {
    fontSize: 18,
    fontWeight: 800,
    color: '#F8FAFC',
  },
  metricSub: {
    fontSize: 12,
    color: '#94A3B8',
  },
  leaderboardBox: {
    padding: 16,
    borderRadius: 6,
    background: 'rgba(4, 13, 24, 0.9)',
    border: '1px solid rgba(74, 222, 128, 0.3)',
    display: 'grid',
    gap: 12,
  },
  leaderboardHead: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
  },
  leaderboardTitle: {
    fontSize: 14,
    fontWeight: 800,
    color: '#F8FAFC',
  },
  leaderboardStats: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 12,
  },
  lbStat: {
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
  },
  lbLabel: {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#94A3B8',
  },
  lbValue: {
    fontSize: 16,
    fontWeight: 800,
    color: '#F8FAFC',
  },
  lbValueGreen: {
    fontSize: 16,
    fontWeight: 800,
    color: '#4ADE80',
  },
  actionsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
  },
  primaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    padding: '0 20px',
    borderRadius: 6,
    border: 'none',
    background: '#00D4FF',
    color: '#04101B',
    fontSize: 14,
    fontWeight: 900,
    cursor: 'pointer',
  },
  primaryBtnLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    padding: '0 20px',
    borderRadius: 6,
    background: '#00D4FF',
    color: '#04101B',
    fontSize: 14,
    fontWeight: 900,
    textDecoration: 'none',
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    padding: '0 16px',
    borderRadius: 6,
    border: '1px solid rgba(56, 189, 248, 0.45)',
    background: 'rgba(15, 23, 42, 0.85)',
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  secondaryBtnLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    padding: '0 16px',
    borderRadius: 6,
    border: '1px solid rgba(56, 189, 248, 0.45)',
    background: 'rgba(15, 23, 42, 0.85)',
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: 700,
    textDecoration: 'none',
  },
  ghostBtnLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.3)',
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: 700,
    textDecoration: 'none',
  },
  recoveryCard: {
    padding: 24,
    borderRadius: 8,
    background: '#06101F',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    display: 'grid',
    gap: 14,
  },
  recoveryHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  recoveryTitle: {
    margin: 0,
    fontSize: 22,
    fontWeight: 900,
    color: '#F8FAFC',
  },
  recoveryCopy: {
    margin: 0,
    fontSize: 14,
    color: '#CBD5E1',
    lineHeight: 1.5,
  },
};
