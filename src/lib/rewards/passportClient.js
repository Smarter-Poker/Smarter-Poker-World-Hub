import { supabase } from "../supabase";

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
