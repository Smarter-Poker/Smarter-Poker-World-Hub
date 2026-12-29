/**
 * GET / PUT /api/training/preferences
 * -----------------------------------------------------------------------------
 * Server-persisted Training Arena user preferences stored in
 * `public.training_tool_records` (`tool_id = 'arena-preferences'`,
 * `record_type = 'preferences'`, `record_key = 'default'`).
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { TRAINING_PREFERENCES_SAVE } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { validShelf, normalizedShelf } from '../../../src/lib/training/lessonShelfData.mjs';
import { normalizeUserPreferences } from '../../../src/lib/training/wave16Core.mjs';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '8kb',
    },
  },
};

const TOOL_ID = 'arena-preferences';
const RECORD_TYPE = 'preferences';
const RECORD_KEY = 'default';
const MAX_PAYLOAD_BYTES = 8192;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

// A colon reserves this ID outside the generic tool-records API.
// Separate record from the table preferences. Supabase enforces a unique
// (user_id, tool_id, record_key). Every update must match the revision read.
async function lessonPreferences(req, res, supabase, owner) {
  const record = { user_id: owner, tool_id: 'lesson:shelf', record_type: RECORD_TYPE, record_key: RECORD_KEY };
  const table = supabase.from('training_tool_records');
  const owned = query => query.eq('user_id', owner).eq('tool_id', record.tool_id)
    .eq('record_type', RECORD_TYPE).eq('record_key', RECORD_KEY);
  const writing = req.method === 'PUT';
  let query;
  if (writing) {
    const { owner: expected, revision, shelf } = req.body || {};
    if (expected !== owner) {
      return res.status(403).json({ success: false, error: 'Training account changed' });
    }
    if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER || !validShelf(shelf)) {
      return res.status(400).json({ success: false, error: 'Invalid lesson bookmarks' });
    }
    const row = { data: { revision: revision + 1, shelf: normalizedShelf(shelf) }, updated_at: new Date().toISOString() };
    query = revision === 0 ? table.insert({ ...record, ...row })
      : owned(table.update(row)).eq('data->>revision', String(revision));
    query = query.select('data');
  } else {
    query = owned(table.select('data'));
  }
  const { data, error } = await withTrainingQueryTimeout(query.maybeSingle(), 6500, 'TRAINING_PREFERENCES_TIMEOUT');
  if (writing && (error?.code === '23505' || (!error && !data))) {
    return res.status(409).json({ success: false, error: 'Lesson bookmarks changed' });
  }
  if (error || (data && (!Number.isSafeInteger(data.data?.revision) || data.data.revision < 1 || !validShelf(data.data.shelf)))) {
    return res.status(503).json({ success: false, error: 'Lesson bookmarks unavailable' });
  }
  return res.status(200).json({
    success: true, owner, revision: data?.data.revision ?? 0, shelf: normalizedShelf(data?.data.shelf),
  });
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const limitGroup = req.method === 'GET' ? LIMITS.read : TRAINING_PREFERENCES_SAVE.limit;
  if (!applyRateLimit(req, res, limitGroup)) return;

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ success: false, error: 'Auth required' });
  }

  try {
    const supabase = getSupabase();
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    if (req.query?.scope === 'lessons') {
      return await lessonPreferences(req, res, supabase, user.id);
    }
    if (req.query?.scope !== undefined) {
      return res.status(400).json({ success: false, error: 'Invalid preference scope' });
    }

    if (req.method === 'GET') {
      const { data: row, error } = await withTrainingQueryTimeout(
        supabase
          .from('training_tool_records')
          .select('id, data, updated_at')
          .eq('user_id', user.id)
          .eq('tool_id', TOOL_ID)
          .eq('record_type', RECORD_TYPE)
          .eq('record_key', RECORD_KEY)
          .maybeSingle(),
        6_500,
        'TRAINING_PREFERENCES_TIMEOUT',
      );

      if (error) {
        console.warn('[TrainingPreferences] Read failed:', error.message);
        return res.status(503).json({ success: false, error: 'Unable to load training preferences' });
      }

      const preferences = normalizeUserPreferences(row?.data || {});
      return res.status(200).json({
        success: true,
        preferences,
        updatedAt: row?.updated_at || null,
      });
    }

    // PUT
    const rawBody = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body.preferences && typeof req.body.preferences === 'object' && !Array.isArray(req.body.preferences)
        ? req.body.preferences
        : req.body)
      : null;

    if (!rawBody) {
      return res.status(400).json({ success: false, error: 'Preferences payload must be a JSON object' });
    }

    const serializedSize = Buffer.byteLength(JSON.stringify(rawBody), 'utf8');
    if (serializedSize > MAX_PAYLOAD_BYTES) {
      return res.status(413).json({ success: false, error: 'Preferences payload exceeds 8KB limit' });
    }

    const { data: existingRow, error: existingError } = await withTrainingQueryTimeout(
      supabase
        .from('training_tool_records')
        .select('id, data')
        .eq('user_id', user.id)
        .eq('tool_id', TOOL_ID)
        .eq('record_type', RECORD_TYPE)
        .eq('record_key', RECORD_KEY)
        .maybeSingle(),
      6_500,
      'TRAINING_PREFERENCES_TIMEOUT',
    );

    if (existingError) {
      console.warn('[TrainingPreferences] Pre-merge read failed:', existingError.message);
      return res.status(503).json({ success: false, error: 'Unable to load existing training preferences' });
    }

    const existingData = existingRow?.data && typeof existingRow.data === 'object' && !Array.isArray(existingRow.data)
      ? existingRow.data
      : {};
    const existingPush = existingData.pushPrefs && typeof existingData.pushPrefs === 'object' && !Array.isArray(existingData.pushPrefs)
      ? existingData.pushPrefs
      : {};
    const incomingPush = rawBody.pushPrefs && typeof rawBody.pushPrefs === 'object' && !Array.isArray(rawBody.pushPrefs)
      ? rawBody.pushPrefs
      : {};
    const existingHotkeys = existingData.customHotkeys && typeof existingData.customHotkeys === 'object' && !Array.isArray(existingData.customHotkeys)
      ? existingData.customHotkeys
      : {};
    const incomingHotkeys = rawBody.customHotkeys && typeof rawBody.customHotkeys === 'object' && !Array.isArray(rawBody.customHotkeys)
      ? rawBody.customHotkeys
      : {};

    const mergedRaw = {
      ...existingData,
      ...rawBody,
      pushPrefs: { ...existingPush, ...incomingPush },
      customHotkeys: { ...existingHotkeys, ...incomingHotkeys },
    };

    const preferences = normalizeUserPreferences(mergedRaw);
    const now = new Date().toISOString();

    const { data: saved, error: upsertError } = await withTrainingQueryTimeout(
      supabase
        .from('training_tool_records')
        .upsert(
          {
            user_id: user.id,
            tool_id: TOOL_ID,
            record_type: RECORD_TYPE,
            record_key: RECORD_KEY,
            data: preferences,
            updated_at: now,
          },
          { onConflict: 'user_id,tool_id,record_key' },
        )
        .select('id, data, updated_at')
        .maybeSingle(),
      6_500,
      'TRAINING_PREFERENCES_TIMEOUT',
    );

    if (upsertError) {
      console.warn('[TrainingPreferences] Write failed:', upsertError.message);
      return res.status(503).json({ success: false, error: 'Unable to save training preferences' });
    }

    return res.status(200).json({
      success: true,
      preferences: normalizeUserPreferences(saved?.data || preferences),
      updatedAt: saved?.updated_at || now,
    });
  } catch (err) {
    if (err?.code === 'TRAINING_PREFERENCES_TIMEOUT') {
      return res.status(503).json({ success: false, code: 'TRAINING_PREFERENCES_TIMEOUT', error: 'Training preferences timed out. Please retry.' });
    }
    try { reportApiError(err, req); } catch (_reportErr) {
      console.warn('[TrainingPreferences] Error reporting failed:', _reportErr?.message || _reportErr);
    }
    console.warn('[TrainingPreferences] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Training preferences request failed' });
    }
    return undefined;
  }
}
