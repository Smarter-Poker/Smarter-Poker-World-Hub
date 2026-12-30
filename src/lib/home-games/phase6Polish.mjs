/**
 * Home Games Phase 6 Polish & Privacy Hardening (client/shared pure helper).
 * Never statically imported into SSR pages (guarded by phase6 law test).
 * Provides:
 *  - 15-Second Paste-Your-Existing-Invite parser (redacts street addresses & map links)
 *  - Pure zero-dependency JPEG APP1/EXIF GPS metadata stripper
 *  - Subscribable webcal:// calendar URL & /hg/<slug> short link builders
 *  - Source-to-Seat Attribution Funnel calculator
 *  - Day-14 Inactive Club Nudge detector
 */

import { parseExistingInviteText as parseHostInvite } from './hostAdImport.mjs';
export function parseExistingInviteText(raw) { return parseHostInvite(raw); }

/**
 * Strips all JPEG APP1 (0xFFE1 — EXIF / GPS / XMP) segments from a JPEG Uint8Array
 * without decoding or re-encoding pixels. Non-JPEG buffers are returned unchanged.
 */
export function stripJpegExifGps(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }
  const chunks = [bytes.subarray(0, 2)];
  let pos = 2;
  while (pos + 1 < bytes.length) {
    if (bytes[pos] !== 0xff) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    const marker = bytes[pos + 1];
    // Start of Scan (0xDA) or End of Image (0xD9): copy remainder untouched
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    // Standalone markers (RST0-RST7, TEM) have no length field
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      chunks.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    if (pos + 4 > bytes.length) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (segLen < 2 || pos + 2 + segLen > bytes.length) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    // Drop APP1 (0xE1: EXIF/GPS/XMP) and APP2/COM (0xFE) metadata
    if (marker !== 0xe1 && marker !== 0xfe) {
      chunks.push(bytes.subarray(pos, pos + 2 + segLen));
    }
    pos += 2 + segLen;
  }
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function buildWebcalUrl(slug = '') {
  const clean = String(slug || '').trim();
  if (!clean) return '';
  return `webcal://smarter.poker/api/public/home-games/${encodeURIComponent(clean)}/calendar.ics`;
}

export function buildShortTableTentUrl(slug = '') {
  const clean = String(slug || '').trim();
  if (!clean) return '';
  return `https://smarter.poker/hg/${encodeURIComponent(clean)}`;
}

export function computeAttributionFunnel({ views = 0, follows = 0, seats = 0, checkins = 0 } = {}) {
  const v = Math.max(0, Number(views) || 0);
  const f = Math.max(0, Number(follows) || 0);
  const s = Math.max(0, Number(seats) || 0);
  const c = Math.max(0, Number(checkins) || 0);
  const pct = (num, den) => (den > 0 ? Math.min(100, Math.round((num / den) * 100)) : 0);
  return {
    views: v,
    follows: f,
    seats: s,
    checkins: c,
    viewToFollowPct: pct(f, v),
    followToSeatPct: pct(s, f),
    seatToCheckinPct: pct(c, s),
  };
}

export function isClubInactiveNudgeDue(lastEventIso = '', nowMs = Date.now(), thresholdDays = 14) {
  if (!lastEventIso) return true;
  const ms = Date.parse(lastEventIso);
  if (!Number.isFinite(ms)) return true;
  const days = (nowMs - ms) / (24 * 60 * 60 * 1000);
  return days >= Math.max(1, Number(thresholdDays) || 14);
}
