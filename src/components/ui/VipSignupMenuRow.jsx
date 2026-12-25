/**
 * SIGN UP FOR VIP IS THE TOP SETTING IN THE WORLD HUB HAMBURGER MENU.
 *
 * Dan, 2026-12-17, verbatim: "the top setting under both the world hub page,
 * and the poker arena page in the hamburger menu's should be 'sign up for
 * vip'. where they are offered the $1 Monthly VIP for the first month 25 Chips
 * & 500 Diamonds." Then "THEY SHOULD BOTH SAY $1", and the whole follow-up
 * list built the same evening.
 *
 * The row renders what the server decided for this account
 * (src/lib/store/vipMenuOffer.mjs, read through /api/store/vip-membership-status):
 * the $1 month, the comeback month, the regular price, a free phone month to
 * verify for, a failed renewal to fix ("Update Your Card") or a VIP term that
 * is about to end ("Keep Your VIP"). It never decides a price itself and it
 * starts no checkout of its own: every link lands on the page that does.
 *
 * WHO SEES IT. VIP access is not a VIP signup (Dan, 2026-12-17: "make sure
 * if they have never signed up for the $1 vip it is never hidden"; CLAUDE.md
 * 10.46): a member on a free month keeps the $1 row; a Card or Lifetime member
 * sees nothing (Notifications stays first). An answer that has not arrived
 * shows nothing, so a member is never flashed a sign-up plate, and a verified
 * payment re-reads the answer in every open tab (vipMenuRowVisible,
 * useVipMenuOffer).
 *
 * Club Arena carries the same row, words and look (its HamburgerMenu.tsx and
 * vipSignupMenuCopy.ts), from the same server answer.
 */
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useAvatar } from '../../contexts/AvatarContext';
import { getAuthUser } from '../../lib/authUtils';
import { useVipMenuOffer, usePublicVipIntroOffer } from '../../lib/store/useVipIntroOffer';
import { captureStoreEvent } from '../../lib/store/storeAnalytics';
import { useVipOfferSeen } from '../../lib/store/vipOfferSeen';
import { vipSignInHref } from '../../lib/store/vipNavigation.mjs';
import {
  VIP_MONTHLY_PATH,
  vipMenuRowVisible,
  vipSignupCopyVariant,
  vipSignupRowCopy,
  vipSignupRowHref,
} from '../../lib/store/vipMenuOffer.mjs';

export const VIP_SIGNUP_VISITOR_KEY = 'sp-vip-visitor-id';

/** A stable per-browser key for a signed-out visitor's wording variant. */
export function vipVisitorKey() {
  try {
    let id = window.localStorage.getItem(VIP_SIGNUP_VISITOR_KEY);
    if (!id && window.crypto?.randomUUID) {
      id = window.crypto.randomUUID();
      window.localStorage.setItem(VIP_SIGNUP_VISITOR_KEY, id);
    }
    return id || null;
  } catch (_) {
    return null;
  }
}

/**
 * Whose answer to read: 'member' (VIP access; the server says whether the $1
 * signup is still theirs), 'player', 'visitor', or 'unknown' (nothing yet).
 * Pure, so the rule is tested without a browser.
 */
export function vipSignupMenuAudience({
  userId = null,
  isVip = false,
  vipResolved = false,
  storedSessionRead = false,
  storedUserId = null,
} = {}) {
  if (userId) {
    if (isVip === true) return 'member';
    return vipResolved === true ? 'player' : 'unknown';
  }
  if (!storedSessionRead) return 'unknown';
  // A stored session the avatar context has not confirmed yet is still unknown.
  return storedUserId ? 'unknown' : 'visitor';
}

/* The VIP crest the VIP page's plan cards wear (src/components/store/StoreCards.js).
   Dan, 2026-12-17: "use what we already use in the vip page". Club Arena draws
   the same file from the same origin. */
export const VIP_SIGNUP_CREST_SRC = '/images/smarterdesign/headers/vip-crest.webp';

export const VIP_SIGNUP_PLATE_CSS = `
.sp-vip-signup-row {
  position: relative; display: flex; align-items: center; gap: 12px;
  margin: 0 12px 10px; padding: 11px 12px 13px 11px; min-height: 64px;
  box-sizing: border-box; border-radius: 10px; text-decoration: none;
  color: #f4f7fb; overflow: hidden; isolation: isolate;
  background:
    radial-gradient(120% 150% at 0% 0%, rgba(58, 160, 255, 0.2), rgba(58, 160, 255, 0) 46%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.04) 46%, rgba(0, 0, 0, 0) 50%, rgba(0, 0, 0, 0.34) 100%),
    linear-gradient(180deg, #2c333d 0%, #1a2029 48%, #10151c 52%, #070a0f 100%);
  border: 1px solid rgba(176, 188, 202, 0.9);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.55),
    inset 0 -2px 0 rgba(0, 0, 0, 0.66),
    inset 0 0 0 1px rgba(2, 6, 12, 0.9),
    inset 0 0 22px rgba(58, 160, 255, 0.12),
    0 0 0 1px rgba(3, 8, 14, 0.92),
    0 0 16px rgba(58, 160, 255, 0.32),
    0 8px 18px rgba(3, 7, 12, 0.42);
}
.sp-vip-signup-row::after {
  content: ''; position: absolute; inset: auto 14px 1px; height: 2px; border-radius: 2px;
  background: linear-gradient(90deg, transparent, #7cc4ff, transparent);
  box-shadow: 0 0 10px rgba(58, 160, 255, 0.95);
}
.sp-vip-signup-row[data-tone='alert'] {
  border-color: rgba(255, 120, 120, 0.86);
  box-shadow:
    inset 0 1px 0 rgba(255, 220, 220, 0.45),
    inset 0 -2px 0 rgba(0, 0, 0, 0.66),
    inset 0 0 0 1px rgba(2, 6, 12, 0.9),
    inset 0 0 22px rgba(255, 80, 80, 0.12),
    0 0 0 1px rgba(3, 8, 14, 0.92),
    0 0 16px rgba(255, 80, 80, 0.32),
    0 8px 18px rgba(3, 7, 12, 0.42);
}
.sp-vip-signup-row[data-tone='alert']::after {
  background: linear-gradient(90deg, transparent, #ff8a8a, transparent);
  box-shadow: 0 0 10px rgba(255, 80, 80, 0.95);
}
.sp-vip-signup-row:active { transform: translateY(1px); filter: brightness(0.92); }
.sp-vip-signup-row:focus-visible { outline: 2px solid #7cc4ff; outline-offset: 2px; }
.sp-vip-signup-crown {
  flex: none; width: 52px; height: 41px; display: block;
  filter: drop-shadow(0 3px 4px #000);
}
.sp-vip-signup-crown img { display: block; width: 100%; height: 100%; object-fit: contain; }
.sp-vip-signup-copy { flex: 1; min-width: 0; }
.sp-vip-signup-label {
  display: block; font-size: 15px; font-weight: 800; letter-spacing: 0.02em; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
  background: linear-gradient(180deg, #ffffff 0%, #dfe6ee 45%, #9aa6b4 55%, #f1f5f9 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.85));
}
.sp-vip-signup-description {
  display: block; margin-top: 3px; font-size: 11.5px; line-height: 1.3; font-weight: 600; color: #cfe6ff;
}
.sp-vip-signup-row[data-tone='alert'] .sp-vip-signup-description { color: #ffc2c2; }
.sp-vip-signup-pill {
  display: inline-block; margin-top: 6px; padding: 4px 9px; border-radius: 999px; white-space: nowrap;
  font-size: 10.5px; font-weight: 800; letter-spacing: 0.02em; color: #04121f;
  background: linear-gradient(180deg, #bfe6ff 0%, #4fb2ff 48%, #1877f2 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.75), inset 0 -1px 0 rgba(4, 40, 96, 0.6),
    0 0 0 1px #06203f, 0 0 12px rgba(60, 160, 255, 0.65);
}
.sp-vip-signup-row[data-tone='alert'] .sp-vip-signup-pill {
  color: #2a0505;
  background: linear-gradient(180deg, #ffd0d0 0%, #ff6b6b 48%, #d92020 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.75), inset 0 -1px 0 rgba(96, 4, 4, 0.6),
    0 0 0 1px #3f0606, 0 0 12px rgba(255, 70, 70, 0.65);
}
.sp-vip-signup-chevron { flex: none; color: #c9d3de; }
`;

/** The plate itself: copy in, link out. Shared by the menu and the home page. */
export function VipSignupPlate({ copy, href, state, onActivate, ariaPrefix = '' }) {
  return (
    <Link
      href={href}
      className="sp-vip-signup-row"
      data-vip-signup-state={state}
      data-tone={copy.tone}
      aria-label={`${ariaPrefix}${copy.label}. ${copy.pill ? `${copy.pill}. ` : ''}${copy.line}`}
      onClick={onActivate}
    >
      <span className="sp-vip-signup-crown" aria-hidden="true">
        <img src={VIP_SIGNUP_CREST_SRC} alt="" width="168" height="132" decoding="async" />
      </span>
      <span className="sp-vip-signup-copy">
        <span className="sp-vip-signup-label">{copy.label}</span>
        <span className="sp-vip-signup-description">{copy.line}</span>
        {copy.pill ? <span className="sp-vip-signup-pill">{copy.pill}</span> : null}
      </span>
      <ChevronRight className="sp-vip-signup-chevron" size={16} aria-hidden="true" />
    </Link>
  );
}

/**
 * Everything a surface needs to render the row for the current viewer, or
 * null when nothing is to be shown. `entry` names the surface (wh_menu,
 * wh_home) for the link and the funnel.
 */
export function useVipSignupRow({ entry = 'wh_menu', open = true } = {}) {
  const { user = null, isVip = false, vipResolved = false } = useAvatar() || {};
  const userId = user?.id || null;
  // The stored session is read after mount so server and first client render agree.
  const [stored, setStored] = useState({ read: false, userId: null, visitorKey: null });
  useEffect(() => {
    if (userId) return;
    let id = null;
    try { id = getAuthUser()?.id || null; } catch (_) { id = null; }
    setStored({ read: true, userId: id, visitorKey: id ? null : vipVisitorKey() });
  }, [userId, open]);

  const audience = vipSignupMenuAudience({
    userId, isVip, vipResolved, storedSessionRead: stored.read, storedUserId: stored.userId,
  });
  const liveVip = userId ? (vipResolved ? isVip === true : null) : false;
  const member = useVipMenuOffer(userId, { open: Boolean(open) && Boolean(userId), liveVip });
  const publicOffer = usePublicVipIntroOffer(Boolean(open) && audience === 'visitor');

  let offer = null;
  if (audience === 'visitor') {
    offer = publicOffer === null ? null : { state: publicOffer ? 'intro' : 'regular' };
  } else if (userId && vipResolved) {
    // The server's answer; once a read has finished without one, the row
    // still offers VIP to a non-member, with no price.
    offer = member.menuOffer || (member.loaded && isVip !== true ? { state: 'unknown' } : null);
  }
  const visible = audience === 'visitor' ? Boolean(offer) : vipMenuRowVisible(offer, liveVip);
  if (!visible) return null;

  const variant = offer.state === 'intro' ? vipSignupCopyVariant(userId || stored.visitorKey) : null;
  const copy = vipSignupRowCopy(offer, { variant: variant || 'a' });
  const href =
    audience === 'visitor'
      ? vipSignInHref('vip-monthly', VIP_MONTHLY_PATH)
      : vipSignupRowHref(offer, { entry });
  return { offer, copy, href, variant, entry };
}

/** Funnel events (contract section 6): first-party, same tab session as checkout. */
export function trackVipSignupRow(event, row) {
  captureStoreEvent(event, {
    route: 'vip',
    entry: row.entry,
    state: row.offer.state,
    variant: row.variant || 'none',
    native: false,
  });
}

export default function VipSignupMenuRow({ isOpen = true, onClose }) {
  const row = useVipSignupRow({ entry: 'wh_menu', open: isOpen });
  const viewedFor = useRef(null);
  const key = row && isOpen ? `${row.offer.state}:${row.variant || ''}` : null;
  useEffect(() => {
    if (!key) {
      if (!isOpen) viewedFor.current = null;
      return;
    }
    if (viewedFor.current === key) return;
    viewedFor.current = key;
    trackVipSignupRow('vip_signup_row_viewed', row);
  }, [key, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  useVipOfferSeen(Boolean(row) && isOpen && row.offer.state === 'intro');
  if (!row) return null;
  return (
    <div role="group" aria-label="VIP Membership" data-menu-top="vip-signup">
      <style dangerouslySetInnerHTML={{ __html: VIP_SIGNUP_PLATE_CSS }} />
      <VipSignupPlate
        copy={row.copy}
        href={row.href}
        state={row.offer.state}
        onActivate={() => {
          trackVipSignupRow('vip_signup_row_tapped', row);
          onClose?.();
        }}
      />
    </div>
  );
}
