/**
 * GET / POST / DELETE /api/training/range-library
 * -----------------------------------------------------------------------------
 * User-owned custom 13x13 named poker range library persisted in
 * `public.training_tool_records` (`tool_id = 'range-library'`,
 * `record_type = 'custom_range'`).
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getAllHands, VALID_POSITIONS, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '32kb',
    },
  },
};

const TOOL_ID = 'range-library';
const RECORD_TYPE = 'custom_range';
const MAX_PAYLOAD_BYTES = 28672;
const SAFE_KEY = /^[a-z0-9][a-z0-9_.:-]{0,127}$/i;
const VALID_HANDS = new Set(getAllHands());
const POSITION_SET = new Set([...VALID_POSITIONS, 'UTG+2', 'LJ', 'ANY']);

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

function cleanText(raw, maxLen = 120) {
  return String(raw ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeGrid(rawGrid) {
  if (!rawGrid || typeof rawGrid !== 'object' || Array.isArray(rawGrid)) {
    return { ok: false, error: 'Valid 13x13 range grid object is required' };
  }
  const out = {};
  for (const [hand, val] of Object.entries(rawGrid)) {
    if (!VALID_HANDS.has(hand)) continue;
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (val < 0 || val > 100) {
        return { ok: false, error: `Range frequency for ${hand} must be between 0 and 100` };
      }
      const clamped = Math.round(val * 10) / 10;
      if (clamped > 0) out[hand] = clamped;
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      const cell = {};
      let cellSum = 0;
      for (const [action, freq] of Object.entries(val).slice(0, 8)) {
        const cleanAction = cleanText(action, 32);
        if (!cleanAction) continue;
        if (typeof freq === 'boolean' || (typeof freq === 'string' && freq.trim() === '')) {
          return { ok: false, error: `Invalid mixed frequency for ${hand}` };
        }
        const num = Number(freq);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          return { ok: false, error: `Invalid mixed frequency for ${hand}` };
        }
        const rounded = Math.round(num * 10) / 10;
        cell[cleanAction] = rounded;
        cellSum += rounded;
      }
      if (Object.keys(cell).length > 0) {
        if (cellSum > 100.5) {
          return {
            ok: false,
            error: `Mixed action frequencies for ${hand} exceed 100% (sum: ${Math.round(cellSum * 10) / 10}%)`,
          };
        }
        if (cellSum > 0) out[hand] = cell;
      }
    }
  }
  if (Object.keys(out).length === 0) {
    return { ok: false, error: 'Range grid must contain at least one valid poker hand with positive frequency' };
  }
  return { ok: true, grid: out };
}

function formatRangeRow(row) {
  const data = row?.data && typeof row.data === 'object' ? row.data : {};
  return {
    id: row.id,
    recordKey: row.record_key,
    name: cleanText(data.name || 'Untitled Range', 120),
    tag: cleanText(data.tag || 'custom', 40),
    position: POSITION_SET.has(String(data.position || '').toUpperCase())
      ? String(data.position).toUpperCase()
      : 'BTN',
    stackDepth: Number.isFinite(Number(data.stackDepth)) ? Number(data.stackDepth) : 100,
    grid: data.grid && typeof data.grid === 'object' ? data.grid : {},
    notes: cleanText(data.notes || '', 500),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const limitGroup = req.method === 'GET' ? LIMITS.read : LIMITS.write;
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

    if (req.method === 'GET') {
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query?.limit, 10) || 50));
      const { data: rows, error } = await withTrainingQueryTimeout(
        supabase
          .from('training_tool_records')
          .select('id, record_key, data, created_at, updated_at')
          .eq('user_id', user.id)
          .eq('tool_id', TOOL_ID)
          .eq('record_type', RECORD_TYPE)
          .order('updated_at', { ascending: false })
          .limit(limit),
        6_500,
        'TRAINING_RANGE_LIBRARY_TIMEOUT',
      );

      if (error) {
        console.warn('[RangeLibrary] List failed:', error.message);
        return res.status(503).json({ success: false, error: 'Unable to load saved ranges' });
      }

      const ranges = (Array.isArray(rows) ? rows : []).map(formatRangeRow);
      return res.status(200).json({ success: true, ranges });
    }

    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
      if (!body) {
        return res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
      }

      const name = cleanText(body.name, 120);
      if (!name) {
        return res.status(400).json({ success: false, error: 'Range name is required' });
      }

      const gridResult = sanitizeGrid(body.grid);
      if (!gridResult.ok) {
        return res.status(400).json({ success: false, error: gridResult.error });
      }
      const grid = gridResult.grid;

      const rawPos = String(body.position || 'BTN').trim().toUpperCase();
      const position = POSITION_SET.has(rawPos) ? rawPos : 'BTN';
      const rawStack = Number(body.stackDepth ?? 100);
      if (!Number.isFinite(rawStack) || rawStack < 1 || rawStack > 1000) {
        return res.status(400).json({ success: false, error: 'stackDepth must be a number between 1 and 1000' });
      }

      const tag = cleanText(body.tag || 'custom', 40) || 'custom';
      const notes = cleanText(body.notes || '', 500);

      const rawKey = typeof body.recordKey === 'string' ? body.recordKey.trim() : '';
      const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'range';
      const recordKey = rawKey || `range_${slugBase}_${Date.now()}`;
      if (!SAFE_KEY.test(recordKey)) {
        return res.status(400).json({ success: false, error: 'Invalid range recordKey' });
      }

      const payload = {
        name,
        tag,
        position,
        stackDepth: Math.round(rawStack),
        grid,
        notes,
      };
      if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_PAYLOAD_BYTES) {
        return res.status(413).json({ success: false, error: 'Range payload exceeds size limit' });
      }

      const now = new Date().toISOString();
      const { data: saved, error: upsertError } = await supabase
        .from('training_tool_records')
        .upsert(
          {
            user_id: user.id,
            tool_id: TOOL_ID,
            record_type: RECORD_TYPE,
            record_key: recordKey,
            data: payload,
            updated_at: now,
          },
          { onConflict: 'user_id,tool_id,record_key' },
        )
        .select('id, record_key, data, created_at, updated_at')
        .maybeSingle();

      if (upsertError || !saved) {
        console.warn('[RangeLibrary] Upsert failed:', upsertError?.message || 'no row returned');
        return res.status(503).json({ success: false, error: 'Unable to save range' });
      }

      return res.status(200).json({
        success: true,
        range: formatRangeRow(saved),
      });
    }

    // DELETE
    const recordKey = String(
      req.query?.key || req.query?.recordKey || req.body?.recordKey || req.body?.key || '',
    ).trim();
    if (!SAFE_KEY.test(recordKey)) {
      return res.status(400).json({ success: false, error: 'Valid range recordKey is required' });
    }

    const { error: deleteError } = await supabase
      .from('training_tool_records')
      .delete()
      .eq('user_id', user.id)
      .eq('tool_id', TOOL_ID)
      .eq('record_type', RECORD_TYPE)
      .eq('record_key', recordKey);

    if (deleteError) {
      console.warn('[RangeLibrary] Delete failed:', deleteError.message);
      return res.status(503).json({ success: false, error: 'Unable to delete range' });
    }

    return res.status(200).json({ success: true, deletedKey: recordKey });
  } catch (err) {
    if (err?.code === 'TRAINING_RANGE_LIBRARY_TIMEOUT') {
      return res.status(503).json({ success: false, code: 'TRAINING_RANGE_LIBRARY_TIMEOUT', error: 'Saved range library timed out. Please retry.' });
    }
    try { reportApiError(err, req); } catch (_reportErr) {
      console.warn('[RangeLibrary] Error reporting failed:', _reportErr?.message || _reportErr);
    }
    console.warn('[RangeLibrary] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Range library request failed' });
    }
    return undefined;
  }
}
