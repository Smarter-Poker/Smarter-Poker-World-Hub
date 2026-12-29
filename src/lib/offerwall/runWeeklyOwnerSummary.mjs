/**
 * Build, store, and email the Monday owner summary. Uses the existing
 * transactional mail path. Never writes the ledger.
 */
import { ACTIVITY_OWNER_SELECT, LEDGER_OWNER_SELECT, readAllOrNull, selectOrNull } from './ownerOpsRead.mjs';
import { previousChicagoWeekStart } from './chicagoWeek.mjs';
import { WEEKLY_MATCH_SELECT } from './weeklyPayoutMatch.mjs';
import { KILL_SELECT } from './partnerKillSwitch.mjs';
import { OWNER_SUMMARY_EMAIL, SUMMARY_SELECT, buildWeeklyOwnerSummary, weeklyOwnerSummaryMail } from './weeklyOwnerSummary.mjs';
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { runWeeklyPayoutMatch } from './runWeeklyPayoutMatch.mjs';

export async function runWeeklyOwnerSummary(supabase, {
  weekStart = previousChicagoWeekStart(Date.now()),
  sendEmail = sendTransactionalEmail,
  sendStandaloneEmail = false,
  env = process.env,
  now = Date.now(),
} = {}) {
  const matchRun = await runWeeklyPayoutMatch(supabase, { weekStart, env });
  const [ledgerRows, activityRows, offers, killRows] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_user_activity').select(ACTIVITY_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('micro_task_offers').select('id,provider,offer_id,title,status,hidden_reason,updated_at,last_seen_at').order('id')),
    selectOrNull(supabase.from('micro_task_partner_kills').select(KILL_SELECT)),
  ]);
  if (ledgerRows === null || activityRows === null) {
    return { ok: false, error: 'ledger_unreadable', summary: null };
  }
  const matchReport = matchRun.report || {
    weekStart,
    byProvider: await selectOrNull(
      supabase.from('offerwall_weekly_payout_matches').select(WEEKLY_MATCH_SELECT).eq('week_start', weekStart),
    ) || [],
  };
  const summary = buildWeeklyOwnerSummary({
    ledgerRows,
    activityRows,
    offers: offers || [],
    matchReport,
    killRows: killRows || [],
    weekStart,
    now,
  });
  if (summary.error) return { ok: false, error: summary.error, summary };

  // Owner policy (2026-12-28): consolidated into the Monday Daily Digest's
  // Weekly Update card instead of sending a separate weekly email. Store the
  // summary payload durably and only send standalone email when explicitly asked.
  let emailed = { ok: false, error: 'consolidated_into_daily_digest' };
  if (sendStandaloneEmail) {
    const mail = weeklyOwnerSummaryMail(summary);
    emailed = await sendEmail({
      to: OWNER_SUMMARY_EMAIL,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      idempotencyKey: `micro-task-weekly-summary-${summary.weekStart}`,
      env,
    });
  }

  const { data, error } = await supabase.from('offerwall_weekly_owner_summaries').upsert({
    week_start: summary.weekStart,
    payload: summary,
    emailed_at: emailed?.ok ? new Date().toISOString() : null,
    email_ok: emailed?.ok === true,
    email_error: emailed?.ok ? null : (emailed?.error || 'email_failed'),
  }, { onConflict: 'week_start' }).select(SUMMARY_SELECT).maybeSingle();
  if (error) throw error;

  return {
    ok: true,
    summary,
    stored: data,
    email: { ok: emailed?.ok === true, error: emailed?.ok ? null : (emailed?.error || 'email_failed') },
    matchOk: matchRun.ok === true,
  };
}
