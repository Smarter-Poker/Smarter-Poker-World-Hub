/**
 * SIGN UP FOR VIP IS THE TOP SETTING IN THE WORLD HUB HAMBURGER MENU.
 *
 * Dan, 2026-12-17, verbatim: "the top setting under both the world hub page,
 * and the poker arena page in the hamburger menu's should be 'sign up for
 * vip'. where they are offered the $1 Monthly VIP for the first month 25 Chips
 * & 500 Diamonds."
 *
 * The row sits above Notifications for everyone who has not taken the $1
 * signup, including a member on a free VIP month (vipSignupMenuShown), and
 * is absent for a Card or Lifetime member. It starts no
 * checkout of its own: it opens the monthly VIP purchase page, which is the one
 * place a card subscription begins, so the price reviewed there is the price
 * Stripe charges.
 *
 * WHAT THE ROW PROMISES follows the server, never a guess (vipIntroPrompt.mjs):
 *   intro    the account qualifies (or a visitor while the offer is published)
 *            -> the $1 first month with 25 Chips and 500 Diamonds
 *   verify   the server wants a verified contact first -> says so
 *   regular  the account has subscribed before, the offer is off, or the
 *            answer is not known -> the regular monthly price
 * A member who is charged $20 is never shown $1.
 *
 * WHO SEES IT. "Not VIP" has to be an answer, not an absence: a signed-in
 * account whose VIP check has not landed is unknown and sees nothing, so a
 * paying member is never flashed a sign-up plate while the page loads.
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Crown } from 'lucide-react';
import { useAvatar } from '../../contexts/AvatarContext';
import { getAuthUser } from '../../lib/authUtils';
import { useVipIntroPrompt } from '../../lib/store/useVipIntroOffer';
import { VIP_INTRO_PROMPT_COPY, VIP_MONTHLY_PURCHASE_PATH } from '../../lib/store/vipIntroPrompt.mjs';
import { vipSignInHref } from '../../lib/store/vipNavigation.mjs';
import { VIP_SIGNUP_PROMO } from '../../lib/store/vipSignupPromo.mjs';

export const VIP_SIGNUP_MENU_LABEL = 'Sign Up For VIP';

const REGULAR_PILL = `${VIP_INTRO_PROMPT_COPY.regular.price}${VIP_INTRO_PROMPT_COPY.regular.unit}`;

/** One line per server answer. The figures come from the promo terms. */
export const VIP_SIGNUP_MENU_COPY = Object.freeze({
  intro: Object.freeze({
    pill: `$${VIP_SIGNUP_PROMO.priceUsd} First Month`,
    description: `Includes ${VIP_SIGNUP_PROMO.chips} Chips And ${VIP_SIGNUP_PROMO.diamonds} Diamonds`,
  }),
  verify: Object.freeze({
    pill: REGULAR_PILL,
    description: `Verify Your Email Or Phone To Unlock The $${VIP_SIGNUP_PROMO.priceUsd} First Month`,
  }),
  regular: Object.freeze({
    pill: REGULAR_PILL,
    description: 'Unlimited Play And Every VIP Perk. Cancel Anytime.',
  }),
});

/**
 * Who the row is for. Returns 'member' (hide), 'unknown' (hide), 'visitor' or
 * 'player' (show). Pure, so the rule can be tested without a browser.
 */
export function vipSignupMenuAudience({ userId = null, isVip = false, vipResolved = false, storedSessionRead = false, storedUserId = null } = {}) {
  if (userId) {
    if (isVip === true) return 'member';
    return vipResolved === true ? 'player' : 'unknown';
  }
  if (!storedSessionRead) return 'unknown';
  // A stored session the avatar context has not confirmed yet is still unknown.
  return storedUserId ? 'unknown' : 'visitor';
}

/**
 * Is the row on the menu? Everyone who is not a member sees it. A member sees
 * it too until they have taken the $1 signup (Dan, 2026-12-17: "make sure if
 * they have never signed up for the $1 vip it is never hidden"): a free VIP
 * month from phone verification is not a signup. The server says which member
 * that is: 'intro' (never subscribed by card) or 'verify' (never subscribed,
 * contact not proven yet). A Lifetime or Card member gets 'regular' and the
 * row stays off, as does a member whose answer has not landed.
 *
 * WHY THIS IS A FUNCTION: the row first shipped as "absent for a member",
 * which read "has VIP access" as "has signed up". Phone verification grants
 * access without a signup, so every verified player lost the row, and the
 * store told them "You Are Already A VIP Member". Access (isVip) and signup
 * (the server's first-month answer) are two facts; ask the second one.
 */
export function vipSignupMenuShown(audience, promptState) {
  if (audience === 'player' || audience === 'visitor') return true;
  return audience === 'member' && (promptState === 'intro' || promptState === 'verify');
}

/** Where the row leads: the monthly purchase page, through sign-in for a visitor. */
export function vipSignupMenuHref(audience) {
  return audience === 'visitor'
    ? vipSignInHref('vip-monthly', VIP_MONTHLY_PURCHASE_PATH)
    : VIP_MONTHLY_PURCHASE_PATH;
}

const PLATE_CSS = `
.sp-vip-signup-row {
  position: relative; display: flex; align-items: center; gap: 12px;
  margin: 0 12px 10px; padding: 11px 12px 11px 11px; min-height: 64px;
  box-sizing: border-box; border-radius: 12px; text-decoration: none;
  color: #f4f7fb; overflow: hidden; isolation: isolate;
  background:
    radial-gradient(120% 140% at 0% 0%, rgba(255, 214, 120, 0.20), transparent 46%),
    linear-gradient(180deg, #2b323b 0%, #171c23 46%, #0a0d12 100%);
  border: 1px solid #0b0e13;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.30),
    inset 0 -1px 0 rgba(0, 0, 0, 0.75),
    inset 0 0 0 1px rgba(214, 178, 96, 0.55),
    0 1px 0 rgba(255, 255, 255, 0.10),
    0 8px 18px rgba(3, 7, 12, 0.42);
}
.sp-vip-signup-row::before {
  content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background: linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.16) 50%, transparent 62%);
  transform: translateX(-120%);
  animation: sp-vip-signup-sheen 5.2s ease-in-out 0.8s infinite;
}
.sp-vip-signup-row:active { transform: translateY(1px); box-shadow:
    inset 0 2px 6px rgba(0, 0, 0, 0.7), inset 0 0 0 1px rgba(214, 178, 96, 0.7); }
.sp-vip-signup-row:focus-visible { outline: 2px solid #ffd978; outline-offset: 2px; }
.sp-vip-signup-crown {
  flex: none; width: 40px; height: 40px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; color: #3a2606;
  background: radial-gradient(circle at 32% 26%, #fff4c8 0%, #f2c65a 34%, #b9861f 70%, #6e4a0c 100%);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.85), inset 0 -2px 3px rgba(72, 44, 4, 0.75),
    0 0 0 1px #2a1c05, 0 0 12px rgba(255, 200, 80, 0.45);
}
.sp-vip-signup-copy { flex: 1; min-width: 0; }
.sp-vip-signup-label {
  display: block; font-size: 15px; font-weight: 800; letter-spacing: 0.02em; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
  background: linear-gradient(180deg, #ffffff 0%, #dfe6ee 45%, #9aa6b4 55%, #f1f5f9 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.85));
}
.sp-vip-signup-description {
  display: block; margin-top: 3px; font-size: 11.5px; line-height: 1.3; font-weight: 600; color: #f0d48a;
}
.sp-vip-signup-pill {
  flex: none; padding: 6px 10px; border-radius: 999px; white-space: nowrap;
  font-size: 11.5px; font-weight: 800; letter-spacing: 0.02em; color: #04121f;
  background: linear-gradient(180deg, #bfe6ff 0%, #4fb2ff 48%, #1877f2 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.75), inset 0 -1px 0 rgba(4, 40, 96, 0.6),
    0 0 0 1px #06203f, 0 0 12px rgba(60, 160, 255, 0.65);
}
.sp-vip-signup-chevron { flex: none; color: #c9d3de; }
@keyframes sp-vip-signup-sheen { 0%, 62% { transform: translateX(-120%); } 100% { transform: translateX(120%); } }
@media (prefers-reduced-motion: reduce) { .sp-vip-signup-row::before { animation: none; } }
@media (max-width: 340px) { .sp-vip-signup-pill { display: none; } }
`;

export default function VipSignupMenuRow({ isOpen = true, onClose }) {
  const { user = null, isVip = false, vipResolved = false } = useAvatar() || {};
  const userId = user?.id || null;
  // The stored session is read after mount so server and first client render agree.
  const [stored, setStored] = useState({ read: false, userId: null });
  useEffect(() => {
    if (userId) return;
    let id = null;
    try { id = getAuthUser()?.id || null; } catch (_) { id = null; }
    setStored({ read: true, userId: id });
  }, [userId, isOpen]);

  const audience = vipSignupMenuAudience({
    userId, isVip, vipResolved, storedSessionRead: stored.read, storedUserId: stored.userId,
  });
  const asks = audience === 'player' || audience === 'visitor' || audience === 'member';
  const prompt = useVipIntroPrompt(userId, { enabled: Boolean(isOpen) && asks });
  if (!vipSignupMenuShown(audience, prompt.state)) return null;

  const copy = VIP_SIGNUP_MENU_COPY[prompt.state] || VIP_SIGNUP_MENU_COPY.regular;
  return (
    <div role="group" aria-label="VIP Membership" data-menu-top="vip-signup">
      <style dangerouslySetInnerHTML={{ __html: PLATE_CSS }} />
      <Link
        href={vipSignupMenuHref(audience)}
        className="sp-vip-signup-row"
        data-vip-signup-state={prompt.state}
        aria-label={`${VIP_SIGNUP_MENU_LABEL}. ${copy.pill}. ${copy.description}`}
        onClick={() => onClose?.()}
      >
        <span className="sp-vip-signup-crown" aria-hidden="true">
          <Crown size={20} strokeWidth={2.4} />
        </span>
        <span className="sp-vip-signup-copy">
          <span className="sp-vip-signup-label">{VIP_SIGNUP_MENU_LABEL}</span>
          <span className="sp-vip-signup-description">{copy.description}</span>
        </span>
        <span className="sp-vip-signup-pill">{copy.pill}</span>
        <ChevronRight className="sp-vip-signup-chevron" size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
