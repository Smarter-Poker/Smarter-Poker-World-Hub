/**
 * Closes the account behind a verified Meta data-deletion request, the same way
 * pages/api/auth/delete-account.js closes one for its owner.
 *
 * Until 2026-12-25 the route sent fn_close_account a `p_reason` it does not
 * take. PostgREST matches a function by its parameter names, so every closure
 * failed, the request stayed `queued`, and nobody was told
 * (Club Arena issue #13720).
 *
 * Closing cannot be undone, and Meta's request carries no second factor. So it
 * is automatic only when Facebook is the one way into the account and no paid
 * membership is running. Every other request is `queued` for a person.
 * Nothing answers `completed` until every step has finished.
 */
import { alertEventKey, recordOperationalAlerts } from '../operationalAlerts.mjs';
import { removeTheirPictures } from './theirPictures.mjs';

export const DATA_DELETION_ALERT_SOURCE = 'worldhub.data-deletion';
export const DATA_DELETION_ALERT = 'DataDeletionNeedsAPerson';

const ENDED_SUBSCRIPTIONS = new Set(['canceled', 'cancelled', 'incomplete_expired', 'expired']);

const queued = (reason, more = {}) => ({ status: 'queued', detail: { closure_deferred: reason, ...more } });

export async function closeForDataDeletion(supabase, userId) {
  try {
    const { data: record, error: readError } = await supabase.auth.admin.getUserById(userId);
    const identities = record?.user?.identities;
    if (readError || !Array.isArray(identities) || identities.length === 0) return queued('sign_in_methods_unreadable');
    if (identities.some((identity) => identity?.provider !== 'facebook')) return queued('other_sign_in_methods');

    const { data: subscriptions, error: subscriptionError } = await supabase
      .from('vip_subscriptions')
      .select('status')
      .eq('user_id', userId);
    if (subscriptionError || !Array.isArray(subscriptions)) return queued('membership_unreadable');
    if (subscriptions.some((row) => !ENDED_SUBSCRIPTIONS.has(String(row?.status || '').toLowerCase()))) {
      return queued('paid_membership_running');
    }

    const { data: closed, error: closeError } = await supabase.rpc('fn_close_account', { p_user_id: userId });
    if (closeError) return queued(`closure_failed: ${closeError.message}`);
    // A refusal is { ok: false, reason }, and closes nothing.
    if (closed?.ok !== true) return queued(closed?.reason || 'closure_refused');

    const { error: purgeError } = await supabase.rpc('purge_personal_assistant_data', { p_user_id: userId, p_scope: 'all' });
    if (purgeError) return queued(`assistant_data_not_removed: ${purgeError.message}`, { profile_closed: true });

    const pictures = await removeTheirPictures(supabase.storage, userId);
    if (pictures.failures.length > 0) {
      return queued('pictures_not_all_removed', { profile_closed: true, picture_failures: pictures.failures.length });
    }

    // Soft, as in delete-account: a hard delete cascades into the financial journals and is refused.
    const { error: loginError } = await supabase.auth.admin.deleteUser(userId, true);
    if (loginError) return queued(`login_not_removed: ${loginError.message}`, { profile_closed: true });

    if (closed.request_id) {
      const { error: markError } = await supabase.rpc('fn_mark_gdpr_completed', { p_request_id: closed.request_id });
      if (markError) return queued(`erasure_record_open: ${markError.message}`, { profile_closed: true, login_removed: true });
    }
    return { status: 'completed', detail: { closure: 'completed_via_fn_close_account', pictures_removed: pictures.removed } };
  } catch (err) {
    return queued(`closure_failed: ${err?.message || err}`);
  }
}

/** One row per request in the private alert store. It names the request, never the person. */
export async function reportQueuedDataDeletion({ confirmationCode, detail }, { record = recordOperationalAlerts } = {}) {
  await record([{
    source: DATA_DELETION_ALERT_SOURCE,
    alertname: DATA_DELETION_ALERT,
    event_key: alertEventKey({ alert: DATA_DELETION_ALERT, confirmationCode }),
    status: 'firing',
    severity: 'warning',
    payload: {
      summary: 'A Facebook data deletion request could not be finished automatically',
      confirmation_code: confirmationCode,
      reason: detail?.closure_deferred || null,
      profile_closed: detail?.profile_closed === true,
    },
  }]);
}
