/**
 * P5-24 — Verified Session Auto-Sync To World Hub Bankroll
 *
 * GET  /api/bankroll/auto-sync-commander
 *   Reads the authenticated user's `commander_bankroll_auto_sync` preference
 *   and count of verified synced sessions in `bankroll_ledger`.
 *
 * POST /api/bankroll/auto-sync-commander
 *   Toggles opt-in `commander_bankroll_auto_sync` preference AND/OR triggers
 *   an idempotent sync of completed `commander_player_sessions` into the user's
 *   `bankroll_ledger` stamped with an HMAC-signed `"Verified by Club Commander"`
 *   seal (`verification_seal_v1`).
 */
import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { guardBankrollRequest } from '../../../src/lib/bankroll/apiGuard.mjs';
import { isExternalRefConflict } from '../../../src/lib/bankroll/ledgerBatch.mjs';
import {
  VERIFICATION_SEAL_VERSION,
  VERIFIED_COMMANDER_LABEL,
  signCommanderVerificationSeal,
  buildVerifiedSessionNotes,
} from '../../../src/lib/bankroll/commanderAutoSyncSeal.mjs';

const MAX_SYNC_BATCH = 50;

function resolveSealSecret() {
  return String(
    process.env.BANKROLL_SEAL_SECRET ||
    process.env.SUPABASE_JWT_SECRET ||
    ''
  ).trim();
}

function readAutoSyncFlag(profile) {
  if (!profile || typeof profile !== 'object') return false;
  if (typeof profile.commander_bankroll_auto_sync === 'boolean') {
    return profile.commander_bankroll_auto_sync;
  }
  if (profile.settings && typeof profile.settings.commander_bankroll_auto_sync === 'boolean') {
    return profile.settings.commander_bankroll_auto_sync;
  }
  return false;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization, Cookie');

  try {
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

    const user = await guardBankrollRequest(req, res, {
      methods: ['GET', 'POST'],
      verify: (request) => getServerUserWithFallback(request, getSupabase()),
    });
    if (!user) return;

    const supabase = getSupabase();

    // Load user's auto-sync preference (non-private profile columns only)
    const loadProfilePref = async () => {
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('id, settings, commander_bankroll_auto_sync')
        .eq('id', user.id)
        .maybeSingle();

      if (!profErr && prof) return prof;

      // Fallback when dedicated column hasn't been added yet — read safe `settings` JSONB
      const { data: fallbackProf } = await supabase
        .from('profiles')
        .select('id, settings')
        .eq('id', user.id)
        .maybeSingle();
      return fallbackProf || null;
    };

    const loadSyncedSummary = async () => {
      const { data: syncedRows, count } = await supabase
        .from('bankroll_ledger')
        .select('id, entry_date, created_at', { count: 'exact' })
        .eq('user_id', user.id)
        .eq('is_revision', false)
        .like('external_ref', 'commander:%')
        .order('created_at', { ascending: false })
        .limit(1);

      const latest = Array.isArray(syncedRows) && syncedRows.length > 0 ? syncedRows[0] : null;
      return {
        verified_synced_count: typeof count === 'number' ? count : (Array.isArray(syncedRows) ? syncedRows.length : 0),
        last_synced_at: latest?.created_at || null,
      };
    };

    if (req.method === 'GET') {
      const [profile, summary] = await Promise.all([
        loadProfilePref(),
        loadSyncedSummary(),
      ]);

      return res.status(200).json({
        success: true,
        data: {
          commander_bankroll_auto_sync: readAutoSyncFlag(profile),
          verified_synced_count: summary.verified_synced_count,
          last_synced_at: summary.last_synced_at,
          seal_version: VERIFICATION_SEAL_VERSION,
          seal_label: VERIFIED_COMMANDER_LABEL,
        },
      });
    }

    // POST — toggle preference and/or trigger idempotent session sync
    const body = typeof req.body === 'string'
      ? JSON.parse(req.body || '{}')
      : (req.body && typeof req.body === 'object' ? req.body : {});

    const action = String(body.action || '').trim().toLowerCase();
    const hasToggle = typeof body.enabled === 'boolean' || typeof body.commander_bankroll_auto_sync === 'boolean';
    const targetEnabled = typeof body.enabled === 'boolean'
      ? body.enabled
      : (typeof body.commander_bankroll_auto_sync === 'boolean' ? body.commander_bankroll_auto_sync : null);

    let autoSyncEnabled = null;

    if (hasToggle) {
      const currentProfile = await loadProfilePref();
      const nextSettings = {
        ...(currentProfile?.settings && typeof currentProfile.settings === 'object' ? currentProfile.settings : {}),
        commander_bankroll_auto_sync: Boolean(targetEnabled),
      };

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          commander_bankroll_auto_sync: Boolean(targetEnabled),
          settings: nextSettings,
        })
        .eq('id', user.id);

      if (updateErr) {
        // Fallback if dedicated column is not present yet — persist inside settings JSONB
        const { error: fallbackErr } = await supabase
          .from('profiles')
          .update({ settings: nextSettings })
          .eq('id', user.id);

        if (fallbackErr) {
          return res.status(500).json({
            success: false,
            error: 'Could Not Update Commander Bankroll Auto-Sync Preference',
          });
        }
      }
      autoSyncEnabled = Boolean(targetEnabled);
    }

    const shouldSync =
      action === 'sync' ||
      body.sync_now === true ||
      (!hasToggle && action !== 'toggle');

    if (!shouldSync) {
      const summary = await loadSyncedSummary();
      return res.status(200).json({
        success: true,
        data: {
          commander_bankroll_auto_sync: autoSyncEnabled,
          synced_count: 0,
          already_synced_count: 0,
          verified_synced_count: summary.verified_synced_count,
          last_synced_at: summary.last_synced_at,
          seal_version: VERIFICATION_SEAL_VERSION,
          seal_label: VERIFIED_COMMANDER_LABEL,
        },
      });
    }

    const sealSecret = resolveSealSecret();
    if (!sealSecret) {
      return res.status(503).json({
        success: false,
        error: 'Bankroll Verification Seal Configuration Unavailable',
      });
    }

    const batchLimit = Math.max(1, Math.min(MAX_SYNC_BATCH, Number(body.limit) || MAX_SYNC_BATCH));

    const { data: completedSessions, error: sessionsErr } = await supabase
      .from('commander_player_sessions')
      .select('id, venue_id, player_id, check_in_at, check_out_at, status, total_buyin, metadata, notes')
      .eq('player_id', user.id)
      .eq('status', 'completed')
      .order('check_out_at', { ascending: false })
      .limit(batchLimit);

    if (sessionsErr) {
      return res.status(500).json({
        success: false,
        error: 'Unable To Read Completed Commander Sessions',
      });
    }

    const sessions = Array.isArray(completedSessions) ? completedSessions : [];
    if (sessions.length === 0) {
      const [profile, summary] = await Promise.all([
        autoSyncEnabled === null ? loadProfilePref() : Promise.resolve(null),
        loadSyncedSummary(),
      ]);
      return res.status(200).json({
        success: true,
        data: {
          commander_bankroll_auto_sync: autoSyncEnabled !== null ? autoSyncEnabled : readAutoSyncFlag(profile),
          synced_count: 0,
          already_synced_count: 0,
          verified_synced_count: summary.verified_synced_count,
          last_synced_at: summary.last_synced_at,
          synced_entries: [],
          seal_version: VERIFICATION_SEAL_VERSION,
          seal_label: VERIFIED_COMMANDER_LABEL,
        },
      });
    }

    const externalRefs = sessions
      .map((s) => `commander:${String(s.id).replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80)}`)
      .slice(0, MAX_SYNC_BATCH);

    // in-list: bounded to MAX_SYNC_BATCH (50)
    const { data: existingRows } = await supabase
      .from('bankroll_ledger')
      .select('external_ref')
      .eq('user_id', user.id)
      .eq('is_revision', false)
      .in('external_ref', externalRefs.slice(0, MAX_SYNC_BATCH));

    const existingRefSet = new Set(
      (Array.isArray(existingRows) ? existingRows : []).map((r) => String(r.external_ref))
    );

    const syncedEntries = [];
    let alreadySyncedCount = 0;

    for (let i = 0; i < sessions.length; i += 1) {
      const session = sessions[i];
      const extRef = externalRefs[i];
      if (existingRefSet.has(extRef)) {
        alreadySyncedCount += 1;
        continue;
      }

      const meta = session.metadata && typeof session.metadata === 'object' ? session.metadata : {};
      const grossIn = Math.max(0, Math.round((Number(session.total_buyin ?? meta.buy_in ?? 0) || 0) * 100) / 100);
      const grossOut = Math.max(0, Math.round((Number(meta.cash_out ?? meta.total_cashout ?? 0) || 0) * 100) / 100);
      if (grossIn === 0 && grossOut === 0) continue;

      const entryDate = String(session.check_out_at || session.check_in_at || new Date().toISOString()).slice(0, 10);
      const seal = signCommanderVerificationSeal(
        {
          userId: user.id,
          sessionId: session.id,
          venueId: session.venue_id,
          grossIn,
          grossOut,
          entryDate,
        },
        sealSecret
      );

      const ledgerRow = {
        user_id: user.id,
        category: 'poker_cash',
        entry_date: entryDate,
        start_time: session.check_in_at ? String(session.check_in_at).slice(0, 32) : null,
        end_time: session.check_out_at ? String(session.check_out_at).slice(0, 32) : null,
        gross_in: grossIn,
        gross_out: grossOut,
        stakes: meta.stakes ? String(meta.stakes).trim().slice(0, 40) : null,
        game_type: meta.game_type ? String(meta.game_type).trim().toUpperCase().slice(0, 32) : 'NLH',
        notes: buildVerifiedSessionNotes(seal, session.notes || ''),
        is_revision: false,
        external_ref: extRef,
      };

      const { data: inserted, error: insertErr } = await supabase
        .from('bankroll_ledger')
        .insert(ledgerRow)
        .select('id, entry_date, gross_in, gross_out, stakes, game_type, external_ref')
        .maybeSingle();

      if (insertErr) {
        if (isExternalRefConflict(insertErr)) {
          alreadySyncedCount += 1;
          continue;
        }
        throw insertErr;
      }

      syncedEntries.push({
        ...(inserted || { external_ref: extRef, entry_date: entryDate, gross_in: grossIn, gross_out: grossOut }),
        verification_seal_v1: seal,
        seal_label: VERIFIED_COMMANDER_LABEL,
      });
    }

    const [profile, summary] = await Promise.all([
      autoSyncEnabled === null ? loadProfilePref() : Promise.resolve(null),
      loadSyncedSummary(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        commander_bankroll_auto_sync: autoSyncEnabled !== null ? autoSyncEnabled : readAutoSyncFlag(profile),
        synced_count: syncedEntries.length,
        already_synced_count: alreadySyncedCount,
        verified_synced_count: summary.verified_synced_count,
        last_synced_at: summary.last_synced_at,
        synced_entries: syncedEntries,
        seal_version: VERIFICATION_SEAL_VERSION,
        seal_label: VERIFIED_COMMANDER_LABEL,
      },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Unable To Auto-Sync Commander Sessions' });
    }
  }
}
