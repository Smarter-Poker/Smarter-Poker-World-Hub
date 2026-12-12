import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyDurableRateLimit } from '../../../src/lib/apiRateLimit';
const { checkIdempotency } = require('../../../src/lib/club-arena/idempotency');
const { applyRateLimit } = require('../../../src/lib/poker-engine/RateLimiter');

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.
/**
 * Generate Club Logo API — Server-side proxy to xAI Grok
 * ═══════════════════════════════════════════════════════════════
 * POST /api/club-arena/generate-logo
 *
 * Keeps the xAI API key server-side only. The client sends the
 * prompt parameters, this route calls xAI and returns the result.
 *
 * Body: { clubName, style?, theme?, colorScheme? }
 * Response: { success, logoUrl?, error? }
 *
 * [2026-12-10, W1-E] Every call is a billed image generation. Until this date
 * the route took ANY caller: no sign-in, only the in-memory per-instance
 * limiter (60 a minute per address, reset by every new instance), and `theme`
 * and `colorScheme` went into the prompt at any length. It now needs a signed-
 * in account, counts that account against the durable cap the avatar image
 * routes use (`check_rate_limit_strict`, 3 a minute and 20 a day, failing
 * closed), and bounds every field that reaches the prompt.
 */
export const LOGO_FIELD_MAX = { clubName: 80, theme: 200, colorScheme: 80 };

const XAI_API_KEY = (process.env.XAI_API_KEY || '').trim();
const XAI_API_URL = 'https://api.x.ai/v1/images/generations';
const TARGET_LOGO_SIZE = 340;

export default async function handler(req, res) {
  try {

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

  // Round 80: rate-limit before any external xAI call. This route incurs
  // per-call cost on the xAI API and was previously the only un-limited
  // hot endpoint in club-arena. Use the standard 'club-arena/generate-logo'
  // bucket — which falls back to per-IP if no auth is established.
  if (!applyRateLimit(req, res, 'club-arena/generate-logo')) return;

  const db = getServiceSupabase();
  const { user, error: authError } = await getServerUserWithFallback(req, db);
  if (authError || !user?.id) {
    return res.status(401).json({ success: false, error: 'Sign in to generate a logo' });
  }

  // Idempotency guard — prevents duplicate mutations from laggy mobile networks
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (checkIdempotency(req, res)) return;
  }

    if (!XAI_API_KEY) {
        return res.status(500).json({ success: false, error: 'AI image generation not configured on server.' });
    }

    const { clubName, style = 'modern', theme, colorScheme } = req.body || {};

    if (!clubName || typeof clubName !== 'string' || !clubName.trim()) {
        return res.status(400).json({ success: false, error: 'clubName is required' });
    }
    for (const [field, value] of [['clubName', clubName], ['theme', theme], ['colorScheme', colorScheme]]) {
        if (value === undefined || value === null) continue;
        if (typeof value !== 'string' || value.length > LOGO_FIELD_MAX[field]) {
            return res.status(400).json({ success: false, error: `${field} must be text of at most ${LOGO_FIELD_MAX[field]} characters` });
        }
    }

    // Counted only once the request is valid, and before the billed call.
    if (!(await applyDurableRateLimit(db, res, { key: `club-logo-image-model:min:${user.id}`, max: 3, windowSeconds: 60 }))) return;
    if (!(await applyDurableRateLimit(db, res, { key: `club-logo-image-model:day:${user.id}`, max: 20, windowSeconds: 86400 }))) return;

    // Build prompt
    let prompt = `${theme || 'poker club logo'}. `;
    prompt += `High quality, professional design. Suitable for a poker club brand. Clean, modern aesthetic. NO TEXT, NO LETTERS, NO WORDS in the image. Premium, polished look.`;
    if (colorScheme) {
        prompt += ` Color scheme: ${colorScheme}`;
    }

    try {
        const response = await fetch(XAI_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${XAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: 'grok-imagine-image',
                prompt: prompt.trim(),
                n: 1,
                response_format: 'b64_json',
            }),
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            console.warn('[generate-logo] Grok API error:', errorData);
            return res.status(502).json({
                success: false,
                error: errorData.error?.message || errorData.error || `xAI API error: ${response.status}`,
            });
        }

        const data = await response.json();
        const base64Image = data.data?.[0]?.b64_json;

        if (!base64Image) {
            return res.status(502).json({ success: false, error: 'No image data received from API' });
        }

        const logoUrl = `data:image/png;base64,${base64Image}`;

        return res.status(200).json({ success: true, logoUrl });
    } catch (error) {
        if (sendServiceKeyMissing(res, error)) return;
        try { reportApiError(error, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[generate-logo] Failed:', error);
        return res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }

  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    console.warn('[API] Unhandled exception in handler:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal server error', message: err?.message || 'Unknown error' });
    }
  }
}
