import { supabase } from "../supabase";

export async function requestPassport(action = "status", details = {}) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.access_token)
    throw new Error("Sign In To View Your Passport.");
  const readOnly = action === "status" || action === "history";
  const url =
    "/api/rewards/daily-login" +
    (action === "history" ? "?before=" + encodeURIComponent(details.date) : "");
  const response = await fetch(url, {
    method: readOnly ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + data.session.access_token,
      "Content-Type": "application/json",
    },
    ...(readOnly ? {} : { body: JSON.stringify({ action, ...details }) }),
    cache: "no-store",
  });
  if (!response.ok)
    throw new Error("Your Passport Could Not Be Updated. Please Try Again.");
  return response.json();
}
