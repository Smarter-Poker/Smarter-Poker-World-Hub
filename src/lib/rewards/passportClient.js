import { getFreshAccessToken } from "../authUtils";
import { eventBus, EventType } from "../../engine/EventBus";
import { chicagoRewardDate, streakChoice } from "./passportMember.mjs";

export async function requestPassport(action = "status", details = {}) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error("Sign In To View Your Passport.");
  const readOnly = ["status", "history", "legacy"].includes(action);
  const query = new URLSearchParams();
  if (action === "history" || action === "legacy") {
    if (details.date) query.set("before", details.date);
    if (action === "legacy") query.set("legacy", "1");
  }
  const url = "/api/rewards/daily-login" + (query.size ? "?" + query : "");
  const response = await fetch(url, {
    method: readOnly ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    ...(readOnly ? {} : { body: JSON.stringify({ action, ...details }) }),
    cache: "no-store",
  });
  const state = await response.json().catch(() => null);
  if (response.status === 409 && state?.program === "daily_v1") {
    const reasons = {
      choice_changed:
        "Your Available Choices Changed. Select From The Updated List.",
      stamp_required: "Collect The Stamp Before Choosing A Reward.",
      item_unavailable:
        "This Item Is Unavailable. Open Your Collection To Choose Another.",
      reward_date_changed:
        "A New Reward Day Has Started. Today's Reward Is Shown Now.",
      club_membership_required: "Join A Club To Claim This Reward.",
      program_paused:
        "Daily Rewards Are Temporarily Paused. Please Try Again Later.",
      insufficient_diamonds:
        "You Do Not Have Enough Diamonds For A Streak Shield.",
      nothing_to_protect: "There Is No Streak To Protect Yet.",
      already_protected: "Your Streak Is Already Protected.",
      vip_automatic: "Your Streak Is Already Protected.",
      protected_recently: "One Missed Date Can Be Forgiven In Any 7 Dates.",
      not_available: "Streak Protection Is Not Available Right Now.",
      purchase_unavailable:
        "The Shield Could Not Be Bought. No Diamonds Were Spent.",
    };
    const problem = new Error(
      reasons[state.error] ||
        "Your Reward Could Not Be Updated. Please Try Again.",
    );
    problem.rewardState = state;
    throw problem;
  }
  if (!response.ok || !state)
    throw new Error("Your Passport Could Not Be Updated. Please Try Again.");
  return state;
}

/**
 * The player's answer about a missed date, or a shield bought ahead when nothing
 * is being asked. The request id is kept until the server answers: an answer lost
 * on the way may still have bought the shield, and the next press asks about the
 * same purchase. When a question was asked, a second call then settles today's
 * check-in at the streak day the shield kept.
 */
let shieldRequest = null;
export async function answerStreakChoice(userId, protect, asked = true) {
  if (!protect) return requestPassport("visit");
  const date = chicagoRewardDate();
  if (shieldRequest?.userId !== userId || shieldRequest.date !== date)
    shieldRequest = { userId, date, id: crypto.randomUUID(), bought: null };
  if (!shieldRequest.bought) {
    try {
      shieldRequest.bought = await requestPassport("protect", {
        requestId: shieldRequest.id,
      });
    } catch (error) {
      if (!error.rewardState) throw error;
      shieldRequest = null;
      if (!asked) throw error;
      // Answered already in another tab or in Club Arena: nothing waits, so show that.
      const state = await requestPassport("visit", { canAsk: true });
      if (streakChoice(state)) throw error;
      return state;
    }
  }
  const state = asked ? await requestPassport("visit") : shieldRequest.bought;
  shieldRequest = null;
  return state;
}

/**
 * Claims today's Club Arena check-in from World Hub. The date and item are the ones on
 * screen, so a claim pressed across midnight is refused rather than spent on the wrong
 * day, and a second press reads back the same receipt.
 */
export function claimClubCheckIn(ready) {
  return requestPassport("claim", {
    lane: "arena",
    date: ready.date,
    item: ready.item,
  });
}

/** Protects the missed date before the claim. The request id is kept until the server answers. */
let clubShield = null;
export async function protectClubStreak(userId, covers) {
  if (clubShield?.userId !== userId || clubShield.covers !== covers)
    clubShield = { userId, covers, id: crypto.randomUUID() };
  try {
    const answer = await requestPassport("protect", {
      lane: "arena",
      requestId: clubShield.id,
    });
    clubShield = null;
    return answer;
  } catch (error) {
    if (error.rewardState) clubShield = null;
    throw error;
  }
}

/** Tells the balances on screen to read again. They take the amount from the server. */
export function announceAnswer(state, protect) {
  const paid = state.receipt?.diamonds || 0;
  try {
    if (protect)
      eventBus.emit(EventType.DIAMONDS_SPENT, {
        amount: state.protection?.price || 0,
        source: "streak_shield",
      });
    if (paid > 0)
      eventBus.emit(EventType.DIAMONDS_EARNED, {
        amount: paid,
        source: "daily_v1_checkin",
      });
  } catch (_) {
    /* Best Effort: The Wallet Reads Its Balance From The Server. */
  }
}
