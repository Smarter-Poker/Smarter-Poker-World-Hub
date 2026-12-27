import { supabase } from "../supabase";
import { eventBus, EventType } from "../../engine/EventBus";
import { chicagoRewardDate, streakChoice } from "./passportMember.mjs";

export async function requestPassport(action = "status", details = {}) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.access_token)
    throw new Error("Sign In To View Your Passport.");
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
      Authorization: "Bearer " + data.session.access_token,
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
