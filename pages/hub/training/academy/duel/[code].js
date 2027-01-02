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
import styles from '../../../../../src/components/training/academy/AcademyActivities.module.css';
import AcademyShellHeader from '../../../../../src/components/training/academy/AcademyShellHeader';
import { shareOrCopy } from '../../../../../src/lib/academy/shareUtils';
import { countLabel } from '../../../../../src/lib/format/countLabel.mjs';

const ChallengeFriendDuelCard = dynamic(
  () => import('../../../../../src/components/training/academy/ChallengeFriendDuelCard'),
  { ssr: false }
);

const DUEL_CODE_RE = /^SP-D-[A-Z0-9]{4,24}$/i;
// The static page wrapper matches PageTransition disableInitialAnimation
// without shipping unused framer-motion JS in the Friend Duel bundle.
const STATIC_PAGE_STYLE = { width: '100%', minHeight: '100dvh' };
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
    : '5-Round Poker Duel Challenge - Smarter.Poker Poker Academy';
  const seoDescription = duel
    ? `${duel.creatorName} Scored ${duel.score}/${duel.total} In The Smarter.Poker ${modeLabel} Duel (Seed ${duel.seed}). Play The Exact Same ${countLabel(duel.total, duel.mode === 'floor' ? 'Floor Ruling' : 'Showdown Hand')} Free.`
    : 'Play A Deterministic 5-Round Poker Duel On Smarter.Poker Zero-To-Hero Poker Academy.';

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
      text: `${duel.creatorName} Scored ${duel.score}/${duel.total} On The Smarter.Poker ${modeLabel} Duel (Seed ${duel.seed}). Can You Beat Their Score On The Exact Same ${countLabel(duel.total, duel.mode === 'floor' ? 'Floor Ruling' : 'Showdown Hand')}?`,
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
    <div style={STATIC_PAGE_STYLE}>
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        canonical={canonicalPath}
        ogImage={ogImageUrl}
      />

      <HubPageShell className="training" maxWidth={940} header={<UniversalHeader />}>
        <main id="main" className={`smarterdesign ${styles.page}`}>
          <AcademyShellHeader activeTab="practice"
            pageTitle="Friend Duel"
            helpContent={<p>Answer The Same Five Questions As Your Challenger. Accept The Challenge To Begin, Then Compare Your Scores On The Rematch Leaderboard.</p>}
          />

          {!duel ? (
            <section className="sd-panel" style={S.recoveryCard} aria-label="Duel Not Found">
              <div style={S.recoveryHeader}>
                <AlertTriangle size={22} color="#38BDF8" aria-hidden="true" />
                <h2 style={S.recoveryTitle}>Duel Challenge Not Found</h2>
              </div>
              <p style={S.recoveryCopy}>
                {notFoundReason || 'This Signed Duel Link Could Not Be Verified.'}
              </p>
              {duelCode && <small>Challenge Code · <span data-preserve-case="true">{duelCode}</span></small>}
              <div style={S.actionsRow}>
                <Link href="/hub/poker-academy?challenge=showdown" className="sd-button sd-primary" style={S.primaryBtnLink}>
                  <Swords size={16} aria-hidden="true" />
                  <span>Start A Fresh 5-Hand Duel</span>
                </Link>
                <Link href="/hub/poker-academy" className="sd-button" style={S.secondaryBtnLink}>
                  <span>Explore Poker Academy</span>
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* Verified HMAC Challenger Card */}
              <section className="sd-panel" style={S.heroCard} aria-label="Verified Friend Duel Challenge">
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
                  <h2 style={S.heroTitle}>
                    Beat <span data-user-content="true">{duel.creatorName + '’s'}</span> {duel.score}/{duel.total} Score
                  </h2>
                  <p style={S.heroDesc}>
                    Play The Exact Same Deterministic {countLabel(duel.total, duel.mode === 'floor' ? 'Floor Ruling' : 'Showdown Hand')} Seeded Under{' '}
                    <strong style={S.seedInline}>{duel.seed}</strong> And Post Your Rematch Score To The Leaderboard.
                  </p>
                </div>

                {/* Score & Metadata Strip */}
                <div style={S.metricsGrid}>
                  <div className="sd-metric" style={S.metricTile}>
                    <div style={S.metricLabel}>Creator</div>
                    <div data-user-content="true" style={S.metricValueCyan}>{duel.creatorName}</div>
                    {duel.createdAt && (
                      <div style={S.metricSub}>Issued {formatShortDate(duel.createdAt)}</div>
                    )}
                  </div>

                  <div className="sd-metric" style={S.metricTile}>
                    <div style={S.metricLabel}>Verified Score</div>
                    <div style={S.metricValueGreen}>
                      {duel.score} / {duel.total}
                    </div>
                    <div style={S.metricSub}>
                      {Math.round((duel.score / Math.max(1, duel.total)) * 100)}% Accuracy
                    </div>
                  </div>

                  <div className="sd-metric" style={S.metricTile}>
                    <div style={S.metricLabel}>Deterministic Seed</div>
                    <div data-preserve-case="true" style={S.metricValueMono}>{duel.seed}</div>
                    <div style={S.metricSub}>Code <span data-preserve-case="true">{duel.duelCode}</span></div>
                  </div>
                </div>

                {/* Rematch Leaderboard */}
                <div style={S.leaderboardBox} aria-label="Rematch Leaderboard">
                  <div style={S.leaderboardHead}>
                    <Trophy size={16} color="#7DD3FC" aria-hidden="true" />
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
                          ? <>
                              {duel.bestChallengerScore}/{duel.total}
                              {duel.bestChallengerName && <span data-user-content="true"> ({duel.bestChallengerName})</span>}
                            </>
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
                    className="sd-button sd-primary" style={S.primaryBtn}
                  >
                    <Swords size={17} aria-hidden="true" />
                    <span>Accept Challenge &amp; Beat Their Score</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShareChallengeLink}
                    className="sd-button" style={S.secondaryBtn}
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

                  <Link href="/hub/poker-academy" className="sd-button" style={S.ghostBtnLink}>
                    <span>Visit Poker Academy</span>
                  </Link>

                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`Can You Beat This ${duel.score}/${duel.total} Poker Academy 1v1 Spot Duel On Smarter.Poker? Play Free:`)}&url=${encodeURIComponent(`https://smarter.poker/hub/training/academy/duel/${encodeURIComponent(duel.duelCode)}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sd-button"
                    style={{ ...S.ghostBtnLink, textDecoration: 'none' }}
                  >
                    <span>Challenge On X</span>
                  </a>

                  <a
                    href={`https://www.reddit.com/submit?url=${encodeURIComponent(`https://smarter.poker/hub/training/academy/duel/${encodeURIComponent(duel.duelCode)}`)}&title=${encodeURIComponent(`Beat My ${duel.score}/${duel.total} Score In This Free Smarter.Poker Academy 5-Round Duel`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sd-button"
                    style={{ ...S.ghostBtnLink, textDecoration: 'none' }}
                  >
                    <span>Share To Reddit</span>
                  </a>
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
    </div>
  );
}

const S = {
  heroCard: {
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
    background: 'rgba(125, 211, 252, 0.14)',
    border: '1px solid rgba(125, 211, 252, 0.5)',
    color: '#7DD3FC',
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
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
    gap: 12,
  },
  metricTile: {
    padding: 14,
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
    color: '#7DD3FC',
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
    border: '1px solid rgba(125, 211, 252, 0.3)',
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
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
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
    color: '#7DD3FC',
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
    fontSize: 14,
    fontWeight: 900,
  },
  primaryBtnLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    padding: '0 20px',
    fontSize: 14,
    fontWeight: 900,
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    padding: '0 16px',
    fontSize: 13,
    fontWeight: 700,
  },
  secondaryBtnLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    padding: '0 16px',
    fontSize: 13,
    fontWeight: 700,
  },
  ghostBtnLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    padding: '0 14px',
    fontSize: 13,
    fontWeight: 700,
  },
  recoveryCard: {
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
