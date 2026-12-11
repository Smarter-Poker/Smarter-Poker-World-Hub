/**
 * Dynamic OpenGraph Graduation Diploma & Phase Milestone Card Generator
 * GET /api/og/academy-certificate?code=SP-Z2H-2026-A9F4C2&name=Player&date=2026-12-01&track=Live+Cash
 * GET /api/og/academy-certificate?milestone=phase-1&name=Player&score=93
 * GET /api/og/academy-certificate?milestone=felt-lab-champion&name=Player
 *
 * Generates an authoritative 1200x630 Smarter.Poker Zero-to-Hero Poker Academy
 * graduation diploma or Phase Boss / Felt Lab Champion milestone social card via
 * @vercel/og (Satori).
 *
 * Graduation diplomas with a valid certificate code read the verified record
 * (GET /api/training/academy/certificate?code=) on the server, so the name,
 * date, capstone score, courses passed, perfect exams and Academy Diamonds
 * printed on the image come from the database, not from URL parameters. When
 * that read fails the image uses the parameters and prints no counts.
 *
 * House style: #SMARTERDESIGN (square metallic geometry, navy/chrome/cyan/emerald,
 * zero banned gold/amber/purple hexes, zero em/en dashes, every element display:'flex').
 */
import { ImageResponse } from '@vercel/og';
import { getCourseById, getPhaseById } from '../../../src/content/academy/curriculum.js';
import { DUEL_CODE_RE, normalizeDuelCode } from '../../../src/lib/academy/duelContract.mjs';
import { fetchSharedCertificateView, fetchVerifiedCertificateStats } from '../../../src/lib/academy/certificateStats.mjs';

export const config = { runtime: 'edge' };

const MILESTONE_META = {
  'phase-1': {
    eyebrow: 'PHASE 1 BOSS EXAM PASSED',
    title: 'TABLE BASICS & RULES MASTER',
    subtitle: 'Mastered Hand Rankings, Kicker Tie-Breakers, Betting Mechanics, And 6-Max/9-Max Seat Positions.',
    badge: 'PHASE 1 CLEARED',
  },
  'phase-2': {
    eyebrow: 'PHASE 2 BOSS EXAM PASSED',
    title: 'CASINO ETIQUETTE & LINGO PRO',
    subtitle: 'Mastered 120+ Table Lingo Terms, TDA Floor Rulings, Verbal Action Protection, And Live Cardroom Survival.',
    badge: 'PHASE 2 CLEARED',
  },
  'phase-3': {
    eyebrow: 'PHASE 3 BOSS EXAM PASSED',
    title: 'PREFLOP & POKER MATH STRATEGIST',
    subtitle: 'Mastered Opening Ranges By Seat, Facing 3-Bets, Pot Odds, Outs, And The Rule Of 4 And 2.',
    badge: 'PHASE 3 CLEARED',
  },
  'phase-4': {
    eyebrow: 'PHASE 4 BOSS EXAM PASSED',
    title: 'POSTFLOP MULTI-STREET ARCHITECT',
    subtitle: 'Mastered Flop Board Textures, SPR Commitment, Continuation Betting, Turn Barrels, And River Value.',
    badge: 'PHASE 4 CLEARED',
  },
  'phase-5': {
    eyebrow: 'PHASE 5 BOSS EXAM PASSED',
    title: 'EXPLOITS, BANKROLL & PLO FINISHER',
    subtitle: 'Mastered Archetype Exploits, Tilt Control, Variance Math, And Pot-Limit Omaha Transition Rules.',
    badge: 'PHASE 5 CLEARED',
  },
  'felt-lab-champion': {
    eyebrow: 'THE FELT LAB TIER 5 MASTERED',
    title: 'FELT LAB CHAMPION',
    subtitle: 'Cleared Tier 5 Training-Wheels-Off 6-Max Practice Table With 80%+ Decision Accuracy Against All 4 Archetypes.',
    badge: 'FELT LAB CHAMPION',
  },
};

function cleanText(raw, maxLen, fallback) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F\u2013\u2014~]/g, ' ')
    .replace(/[^\w\s.,?!&:·%+\-\/()'#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function sanitizeCertificateCode(raw) {
  const cleaned = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 28);
  return cleaned || 'SP-Z2H-VERIFIED';
}

export default async function handler(req) {
  try {
    const url = new URL(req.url, 'https://smarter.poker');
    const duelParam = String(url.searchParams.get('duel') || '').trim();
    if (duelParam && duelParam !== '0' && duelParam.toLowerCase() !== 'false') {
      const rawMode = String(url.searchParams.get('mode') || '').trim().toLowerCase();
      const duelMode = rawMode === 'floor' ? 'floor' : 'showdown';
      const rawTotal = Number(url.searchParams.get('total'));
      const total =
        Number.isFinite(rawTotal) && rawTotal >= 1 && rawTotal <= 10 ? Math.round(rawTotal) : 5;
      const rawScore = url.searchParams.get('score');
      const parsedDuelScore =
        rawScore !== null && rawScore.trim() !== '' ? Number(rawScore) : NaN;
      const score = Number.isFinite(parsedDuelScore)
        ? Math.max(0, Math.min(10, Math.min(total, Math.round(parsedDuelScore))))
        : total;
      const creatorParam = url.searchParams.get('creator') || url.searchParams.get('name');
      const challengerName = cleanText(creatorParam, 32, 'Academy Challenger');
      const duelCode = DUEL_CODE_RE.test(duelParam) ? normalizeDuelCode(duelParam) : '';
      const duelSeed = cleanText(url.searchParams.get('seed'), 18, '').toUpperCase();
      const modeBadge = duelMode === 'floor' ? 'TDA FLOOR DUEL' : 'SHOWDOWN JUDGE DUEL';

      return new ImageResponse(
        (
          <div
            style={{
              width: '1200px',
              height: '630px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '44px 52px',
              backgroundColor: '#040D18',
              backgroundImage:
                'linear-gradient(135deg, #06101F 0%, #0B1220 55%, #061828 100%)',
              color: '#F8FAFC',
              fontFamily: 'Inter, system-ui, sans-serif',
              border: '2px solid #00D4FF',
            }}
          >
            {/* Top Header Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid rgba(56, 189, 248, 0.3)',
                paddingBottom: '18px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '44px',
                    height: '44px',
                    backgroundColor: 'rgba(0, 212, 255, 0.14)',
                    border: '1px solid #00D4FF',
                    color: '#00D4FF',
                    fontSize: '20px',
                    fontWeight: 900,
                  }}
                >
                  SP
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '14px',
                      fontWeight: 800,
                      letterSpacing: '0.16em',
                      color: '#38BDF8',
                    }}
                  >
                    SMARTER.POKER POKER ACADEMY
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '20px',
                      fontWeight: 900,
                      color: '#F8FAFC',
                      marginTop: '2px',
                    }}
                  >
                    5-HAND POKER DUEL CHALLENGE
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                {duelCode && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      padding: '8px 14px',
                      backgroundColor: 'rgba(15, 23, 42, 0.92)',
                      border: '1px solid rgba(0, 212, 255, 0.5)',
                      color: '#00D4FF',
                      fontSize: '14px',
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                    }}
                  >
                    {duelCode}
                  </div>
                )}
                {!duelCode && duelSeed && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      padding: '8px 14px',
                      backgroundColor: 'rgba(15, 23, 42, 0.92)',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      color: '#BAE6FD',
                      fontSize: '14px',
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                    }}
                  >
                    SEED: {duelSeed}
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '8px 16px',
                    backgroundColor: 'rgba(74, 222, 128, 0.14)',
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    color: '#4ADE80',
                    fontSize: '14px',
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                  }}
                >
                  {duelCode ? 'VERIFIED HMAC RECEIPT' : modeBadge}
                </div>
              </div>
            </div>

            {/* Center Challenge Hero */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
                marginTop: '6px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  fontSize: '16px',
                  fontWeight: 800,
                  letterSpacing: '0.14em',
                  color: '#4ADE80',
                }}
              >
                {`${modeBadge}${duelSeed ? ` · SEED ${duelSeed}` : ''}`}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: '56px',
                  fontWeight: 900,
                  color: '#F8FAFC',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.06,
                }}
              >
                {`Beat ${challengerName}'s ${score}/${total}!`}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: '21px',
                  fontWeight: 500,
                  color: '#CBD5E1',
                  maxWidth: '1000px',
                  lineHeight: 1.38,
                }}
              >
                {duelMode === 'floor'
                  ? 'Same Exact TDA Live Floor Rulings And Angle-Shoot Scenarios. Step Into The Box And Beat This Score.'
                  : 'Same Exact Texas Holdem Showdowns, Kickers, And Split-Pot Traps. Test Your Eye Against This Score.'}
              </div>
            </div>

            {/* Score Pip Meter Strip */}
            <div
              style={{
                display: 'flex',
                gap: '10px',
                width: '100%',
              }}
            >
              {Array.from({ length: total }, (_, idx) => {
                const hit = idx < score;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      flex: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: '44px',
                      backgroundColor: hit
                        ? 'rgba(74, 222, 128, 0.18)'
                        : 'rgba(15, 23, 42, 0.88)',
                      border: hit
                        ? '1px solid #4ADE80'
                        : '1px solid rgba(148, 163, 184, 0.35)',
                      color: hit ? '#4ADE80' : '#94A3B8',
                      fontSize: '15px',
                      fontWeight: 900,
                    }}
                  >
                    {`Q${idx + 1} ${hit ? 'PASS' : 'MISS'}`}
                  </div>
                );
              })}
            </div>

            {/* Footer CTA Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderTop: '1px solid rgba(148, 163, 184, 0.25)',
                paddingTop: '18px',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  {duelCode ? 'VERIFIED DUEL CODE' : 'CHALLENGER'}
                </div>
                <div style={{ display: 'flex', fontSize: '20px', color: '#00D4FF', fontWeight: 900 }}>
                  {duelCode || challengerName}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  TARGET SCORE
                </div>
                <div style={{ display: 'flex', fontSize: '20px', color: '#4ADE80', fontWeight: 900 }}>
                  {`${score} / ${total} Correct`}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '10px 18px',
                  backgroundColor: 'rgba(0, 212, 255, 0.16)',
                  border: '1px solid #00D4FF',
                  color: '#F8FAFC',
                  fontSize: '15px',
                  fontWeight: 900,
                }}
              >
                Play Free At Smarter.Poker/Hub/Training/Academy
              </div>
            </div>
          </div>
        ),
        {
          width: 1200,
          height: 630,
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400',
          },
        }
      );
    }

    const courseId = String(url.searchParams.get('course') || '').trim().toLowerCase();
    const matchedCourse = courseId ? getCourseById(courseId) : null;
    const matchedPhase = matchedCourse ? getPhaseById(matchedCourse.phaseId) : null;

    if (matchedCourse && matchedPhase) {
      const phaseBadge = `PHASE ${matchedPhase.number} · COURSE ${matchedCourse.number}`;
      const courseTitle = cleanText(matchedCourse.title, 68, 'Poker Academy Course');
      const courseSubtitle = cleanText(
        `${matchedPhase.subtitle} - Lab: ${matchedCourse.labTitle}`,
        110,
        'Zero-To-Hero Poker Academy Curriculum'
      );
      const courseLessons = Array.isArray(matchedCourse.lessons)
        ? matchedCourse.lessons.slice(0, 5)
        : [];

      return new ImageResponse(
        (
          <div
            style={{
              width: '1200px',
              height: '630px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '44px 52px',
              backgroundColor: '#040D18',
              backgroundImage:
                'linear-gradient(135deg, #06101F 0%, #0B1220 55%, #061828 100%)',
              color: '#F8FAFC',
              fontFamily: 'Inter, system-ui, sans-serif',
              border: '2px solid #00D4FF',
            }}
          >
            {/* Top Header Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid rgba(56, 189, 248, 0.3)',
                paddingBottom: '18px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '44px',
                    height: '44px',
                    backgroundColor: 'rgba(0, 212, 255, 0.14)',
                    border: '1px solid #00D4FF',
                    color: '#00D4FF',
                    fontSize: '20px',
                    fontWeight: 900,
                  }}
                >
                  SP
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '14px',
                      fontWeight: 800,
                      letterSpacing: '0.16em',
                      color: '#38BDF8',
                    }}
                  >
                    SMARTER.POKER ZERO-TO-HERO ACADEMY
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '20px',
                      fontWeight: 900,
                      color: '#F8FAFC',
                      marginTop: '2px',
                    }}
                  >
                    {cleanText(matchedPhase.title, 48, 'Poker Academy')}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '8px 16px',
                  backgroundColor: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.55)',
                  color: '#00D4FF',
                  fontSize: '14px',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                {phaseBadge}
              </div>
            </div>

            {/* Center Course Hero Block */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                marginTop: '6px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  fontSize: '15px',
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  color: '#4ADE80',
                }}
              >
                5 Micro-Lessons · Interactive Lab · Free Play-Credit Academy
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: '48px',
                  fontWeight: 900,
                  color: '#F8FAFC',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.08,
                  maxWidth: '1060px',
                }}
              >
                {courseTitle}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: '21px',
                  fontWeight: 500,
                  color: '#CBD5E1',
                  maxWidth: '1020px',
                  lineHeight: 1.38,
                }}
              >
                {courseSubtitle}
              </div>
            </div>

            {/* Micro-Lesson Highlights Strip */}
            <div
              style={{
                display: 'flex',
                gap: '10px',
                width: '100%',
              }}
            >
              {courseLessons.slice(0, 3).map((lesson, idx) => (
                <div
                  key={lesson.id}
                  style={{
                    display: 'flex',
                    flex: 1,
                    flexDirection: 'column',
                    gap: '4px',
                    padding: '12px 14px',
                    backgroundColor: 'rgba(15, 23, 42, 0.92)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '11px',
                      fontWeight: 800,
                      color: '#38BDF8',
                    }}
                  >
                    LESSON {idx + 1}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#E2E8F0',
                      lineHeight: 1.3,
                    }}
                  >
                    {cleanText(lesson.title, 48, `Lesson ${idx + 1}`)}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderTop: '1px solid rgba(148, 163, 184, 0.25)',
                paddingTop: '16px',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  HANDS-ON LAB
                </div>
                <div style={{ display: 'flex', fontSize: '18px', color: '#00D4FF', fontWeight: 900 }}>
                  {cleanText(matchedCourse.labTitle, 44, 'Interactive Felt Lab')}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  STUDY SCHEDULE
                </div>
                <div style={{ display: 'flex', fontSize: '17px', color: '#E2E8F0', fontWeight: 800 }}>
                  {cleanText(`${matchedPhase.daysLabel} · ${matchedCourse.estMinutes} Min`, 32, '30-Day Track')}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                <div style={{ display: 'flex', fontSize: '12px', color: '#4ADE80', fontWeight: 700 }}>
                  FREE PLAY-CREDIT ACCESS
                </div>
                <div style={{ display: 'flex', fontSize: '18px', color: '#F8FAFC', fontWeight: 800 }}>
                  Smarter.Poker/Hub/Training/Academy
                </div>
              </div>
            </div>
          </div>
        ),
        {
          width: 1200,
          height: 630,
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400',
          },
        }
      );
    }

    const milestoneKey = String(url.searchParams.get('milestone') || '').trim().toLowerCase();
    const milestone = MILESTONE_META[milestoneKey] || null;
    // A share link (?share=<token>) prints only what the graduate chose to
    // show: their chosen name or none, the date and the public counts. No
    // code, no profile name, and no URL parameter is trusted for any of it.
    const shareToken = milestone ? '' : String(url.searchParams.get('share') || '').trim();
    const shared = shareToken
      ? await fetchSharedCertificateView(url.origin, shareToken, { fetchFn: globalThis.fetch })
      : null;
    const code = shared ? '' : sanitizeCertificateCode(url.searchParams.get('code'));
    const verified = milestone
      ? null
      : shared
        ? { ...shared, recipientName: shared.displayName || 'Academy Graduate' }
        : await fetchVerifiedCertificateStats(url.origin, code, { fetchFn: globalThis.fetch });
    const graduateName = shared
      ? cleanText(verified.recipientName, 40, 'Academy Graduate')
      : cleanText(verified?.recipientName || url.searchParams.get('name'), 36, 'Academy Player');
    const dateLabel = cleanText(
      verified?.graduatedAt ? verified.graduatedAt.slice(0, 10) : url.searchParams.get('date'),
      24,
      'Verified Milestone'
    );
    const trackLabel = shared ? 'Zero-To-Hero Course 1' : cleanText(url.searchParams.get('track'), 28, 'Zero-To-Hero 30-Day Track');
    const rawScoreParam = url.searchParams.get('score');
    const parsedScore =
      rawScoreParam !== null && rawScoreParam.trim() !== '' ? Number(rawScoreParam) : NaN;
    const scorePct =
      verified && verified.capstoneScorePct != null
        ? verified.capstoneScorePct
        : Number.isFinite(parsedScore) && parsedScore >= 0 && parsedScore <= 100
          ? Math.round(parsedScore)
          : null;
    const verifiedStats = verified
      ? [
          { label: 'CAPSTONE SCORE', value: scorePct != null ? `${scorePct}%` : 'Passed' },
          { label: 'COURSES PASSED', value: String(verified.coursesPassedCount) },
          { label: 'PERFECT EXAMS', value: String(verified.perfectExamCount) },
          { label: 'ACADEMY DIAMONDS', value: String(verified.academyDiamondsEarned) },
        ]
      : null;
    const scoreLabel = scorePct !== null ? `${scorePct}% Score` : null;

    const headerTitle = milestone ? milestone.title : 'ZERO-TO-HERO POKER DIPLOMA';
    const statusBadge = milestone ? milestone.badge : 'SERVER-VERIFIED GRADUATE';
    const eyebrowText = milestone ? milestone.eyebrow : 'THIS CERTIFIES THAT';
    const bodyText = milestone
      ? milestone.subtitle
      : 'Completed All 5 Phases, 20 Courses, 100 Interactive Lessons, 10 Felt Labs, And Passed The Server-Graded Day 30 Graduation Capstone.';

    return new ImageResponse(
      (
        <div
          style={{
            width: '1200px',
            height: '630px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '44px 52px',
            backgroundColor: '#040D18',
            backgroundImage:
              'linear-gradient(135deg, #06101F 0%, #0B1220 55%, #061828 100%)',
            color: '#F8FAFC',
            fontFamily: 'Inter, system-ui, sans-serif',
            border: '2px solid #00D4FF',
          }}
        >
          {/* Top Metallic Header Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid rgba(56, 189, 248, 0.3)',
              paddingBottom: '18px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '44px',
                  height: '44px',
                  backgroundColor: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid #00D4FF',
                  color: '#00D4FF',
                  fontSize: '20px',
                  fontWeight: 900,
                }}
              >
                SP
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    display: 'flex',
                    fontSize: '14px',
                    fontWeight: 800,
                    letterSpacing: '0.16em',
                    color: '#38BDF8',
                  }}
                >
                  SMARTER.POKER TRAINING ACADEMY
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: '22px',
                    fontWeight: 900,
                    color: '#F8FAFC',
                    marginTop: '2px',
                  }}
                >
                  {headerTitle}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 16px',
                backgroundColor: 'rgba(74, 222, 128, 0.14)',
                border: '1px solid rgba(74, 222, 128, 0.5)',
                color: '#4ADE80',
                fontSize: '14px',
                fontWeight: 800,
                letterSpacing: '0.08em',
              }}
            >
              {statusBadge}
            </div>
          </div>

          {/* Center Credential Block */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              marginTop: '8px',
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: '16px',
                fontWeight: 700,
                letterSpacing: '0.12em',
                color: '#38BDF8',
              }}
            >
              {eyebrowText}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: '54px',
                fontWeight: 900,
                color: '#F8FAFC',
                letterSpacing: '-0.02em',
                lineHeight: 1.08,
              }}
            >
              {graduateName}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: '21px',
                fontWeight: 500,
                color: '#CBD5E1',
                maxWidth: '980px',
                lineHeight: 1.4,
              }}
            >
              {bodyText}
            </div>
          </div>

          {/* Server-Verified Achievement Strip (diploma with a verified code) */}
          {verifiedStats ? (
            <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
              {verifiedStats.map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    flex: 1,
                    padding: '10px 14px',
                    backgroundColor: 'rgba(15, 23, 42, 0.9)',
                    border: '1px solid rgba(74, 222, 128, 0.4)',
                  }}
                >
                  <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    {stat.label}
                  </div>
                  <div style={{ display: 'flex', fontSize: '24px', color: '#4ADE80', fontWeight: 900 }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          ) : (
          <div
            style={{
              display: 'flex',
              gap: '12px',
              width: '100%',
            }}
          >
            {[
              'P1: Rules & Hand Flow',
              'P2: Lingo & TDA Etiquette',
              'P3: Preflop & Pot Odds',
              'P4: Postflop Blueprint',
              'P5: Bankroll & Live Ready',
            ].map((pillar) => (
              <div
                key={pillar}
                style={{
                  display: 'flex',
                  flex: 1,
                  padding: '12px 14px',
                  backgroundColor: 'rgba(15, 23, 42, 0.9)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  color: '#BAE6FD',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                {pillar}
              </div>
            ))}
          </div>
          )}

          {/* Footer Verification Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid rgba(148, 163, 184, 0.25)',
              paddingTop: '18px',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                {milestone ? 'MILESTONE RESULT' : shared ? 'ISSUED BY' : 'VERIFICATION CODE'}
              </div>
              <div style={{ display: 'flex', fontSize: '20px', color: '#00D4FF', fontWeight: 900 }}>
                {milestone ? scoreLabel || 'Verified Pass' : shared ? 'Smarter.Poker' : code}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                GOAL TRACK
              </div>
              <div style={{ display: 'flex', fontSize: '18px', color: '#E2E8F0', fontWeight: 800 }}>
                {trackLabel}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
              <div style={{ display: 'flex', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                SMARTER.POKER
              </div>
              <div style={{ display: 'flex', fontSize: '18px', color: '#E2E8F0', fontWeight: 800 }}>
                {dateLabel}
              </div>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          // A share image whose record could not be read just now carries no
          // name and no counts. It is kept for a minute, not a day, so one
          // slow read does not become the link's preview until tomorrow.
          'Cache-Control': shareToken && !shared
            ? 'public, max-age=60, s-maxage=60'
            : 'public, max-age=3600, s-maxage=86400',
        },
      }
    );
  } catch (err) {
    console.warn('[og/academy-certificate] render failed:', err?.message || err);
    return new Response('OG generation failed', {
      status: 500,
    });
  }
}
