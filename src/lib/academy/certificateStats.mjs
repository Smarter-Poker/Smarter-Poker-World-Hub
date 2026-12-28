/**
 * Poker Academy graduation certificate: the public achievement counts and the
 * share payload.
 *
 * PURE apart from fetchVerifiedCertificateStats, which takes its fetch as an
 * argument. Shared by the server certificate details
 * (./certificateDetails.server.mjs), the certificate card
 * (GraduationCertificateCard.jsx) and the OpenGraph diploma
 * (pages/api/og/academy-certificate.js).
 *
 * WHAT IS PUBLIC. A verified certificate already shows the graduate's name,
 * graduation date, goal track, capstone score and badge list. It adds three
 * counts read on the server from the graduate's own academy_milestones rows:
 *   perfectExamCount      milestone keys starting 'academy_perfect_score:'
 *   coursesPassedCount    milestone keys starting 'academy_course_complete:'
 *   academyDiamondsEarned sum of diamonds_awarded over those rows
 * Never the keys themselves, award dates, reasons or any other column.
 */

import { isCourseOneMilestone } from '../../content/academy/curriculum.js';

export const PERFECT_SCORE_PREFIX = 'academy_perfect_score:';
export const COURSE_COMPLETE_PREFIX = 'academy_course_complete:';

const CODE_RE = /^SP-Z2H-\d{4}-[A-F0-9]{6}$/i;

function whole(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Counts from academy_milestones rows (milestone_key, diamonds_awarded). */
export function summarizeAcademyMilestones(rows) {
  const perfect = new Set();
  const courses = new Set();
  let diamonds = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isCourseOneMilestone(row)) continue;
    const key = typeof row?.milestone_key === 'string' ? row.milestone_key : '';
    if (key.startsWith(PERFECT_SCORE_PREFIX) && key.length > PERFECT_SCORE_PREFIX.length) perfect.add(key);
    if (key.startsWith(COURSE_COMPLETE_PREFIX) && key.length > COURSE_COMPLETE_PREFIX.length) courses.add(key);
    diamonds += whole(row?.diamonds_awarded);
  }
  return {
    perfectExamCount: perfect.size,
    coursesPassedCount: courses.size,
    academyDiamondsEarned: diamonds,
  };
}

/** Only the public, numeric fields; anything else is dropped. */
export function publicCertificateStats(certificate) {
  const raw = certificate?.capstoneScorePct;
  const score = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
  return {
    capstoneScorePct: Number.isFinite(score) && score >= 0 && score <= 100 ? Math.round(score) : null,
    perfectExamCount: whole(certificate?.perfectExamCount),
    coursesPassedCount: whole(certificate?.coursesPassedCount),
    academyDiamondsEarned: whole(certificate?.academyDiamondsEarned),
  };
}

/** Short achievement line for share text and image alt text. */
export function certificateAchievementLine(certificate) {
  const s = publicCertificateStats(certificate);
  const parts = [];
  if (s.capstoneScorePct != null) parts.push(`${s.capstoneScorePct}% on the graduation capstone`);
  if (s.coursesPassedCount > 0) parts.push(`${s.coursesPassedCount} ${s.coursesPassedCount === 1 ? 'course' : 'courses'} passed`);
  if (s.perfectExamCount > 0) parts.push(`${s.perfectExamCount} perfect ${s.perfectExamCount === 1 ? 'exam' : 'exams'}`);
  if (s.academyDiamondsEarned > 0) parts.push(`${s.academyDiamondsEarned} Academy ${s.academyDiamondsEarned === 1 ? 'Diamond' : 'Diamonds'} earned`);
  return parts.join(', ');
}

/** Canonical public verification URL for a certificate code. */
export function certificateVerifyUrl(code, origin = 'https://smarter.poker') {
  const clean = String(code || '').trim().toUpperCase();
  if (!CODE_RE.test(clean)) return null;
  return `${String(origin).replace(/\/+$/, '')}/hub/training/academy/verify/${clean}`;
}

/** Title, text and URL for the one-tap share of a verified certificate. */
export function buildCertificateSharePayload(certificate, origin = 'https://smarter.poker') {
  const url = certificateVerifyUrl(certificate?.code, origin);
  if (!url) return null;
  const line = certificateAchievementLine(certificate);
  const text = line
    ? `I graduated from the free Smarter.Poker Zero-To-Hero Poker Academy: ${line}. Verify it here:`
    : 'I graduated from the free Smarter.Poker Zero-To-Hero Poker Academy. Verify it here:';
  return {
    title: 'Verified Zero-To-Hero Poker Academy Certificate',
    text,
    url,
  };
}

/**
 * Server-verified stats for the OpenGraph diploma. Reads the public
 * certificate endpoint for the code (the same record the verify page shows),
 * so the image never prints counts a URL parameter claimed. Returns null on
 * any failure; the image then shows no counts.
 */
export async function fetchVerifiedCertificateStats(origin, code, { fetchFn, timeoutMs = 2500 } = {}) {
  const clean = String(code || '').trim().toUpperCase();
  if (!CODE_RE.test(clean) || typeof fetchFn !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(`${String(origin).replace(/\/+$/, '')}/api/training/academy/certificate?code=${encodeURIComponent(clean)}`, {
      headers: { accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res || !res.ok) return null;
    const body = await res.json();
    const cert = body?.verified === true ? body.certificate : null;
    if (!cert || String(cert.code || '').toUpperCase() !== clean) return null;
    return {
      code: clean,
      recipientName: typeof cert.recipientName === 'string' ? cert.recipientName : null,
      graduatedAt: typeof cert.graduatedAt === 'string' ? cert.graduatedAt : null,
      ...publicCertificateStats(cert),
    };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{40,400}$/;

/**
 * The public view behind a certificate share link, for the OpenGraph image
 * (edge runtime, so it asks the share API rather than opening the token).
 * Only the chosen display name (or null), the graduation date and the
 * public counts. Returns null on any failure.
 */
export async function fetchSharedCertificateView(origin, token, { fetchFn, timeoutMs = 2500 } = {}) {
  if (typeof token !== 'string' || !SHARE_TOKEN_RE.test(token) || typeof fetchFn !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(`${String(origin).replace(/\/+$/, '')}/api/training/academy/certificate-share?token=${encodeURIComponent(token)}`, {
      headers: { accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res || !res.ok) return null;
    const body = await res.json();
    const view = body?.success === true ? body.view : null;
    if (!view) return null;
    return {
      displayName: typeof view.displayName === 'string' && view.displayName ? view.displayName : null,
      graduatedAt: typeof view.graduatedAt === 'string' ? view.graduatedAt : null,
      ...publicCertificateStats(view),
    };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Title, text and URL for sharing a certificate share link. No dashes. */
export function buildShareLinkPayload(url, view) {
  const name = typeof view?.displayName === 'string' ? view.displayName.trim() : '';
  return {
    title: 'Poker Academy Graduate',
    text: `${name ? `${name} graduated` : 'I graduated'} from the free Smarter.Poker Zero-To-Hero Poker Academy.`,
    url,
  };
}
