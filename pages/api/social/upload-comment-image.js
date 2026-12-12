/**
 * Upload Comment Image API — Server-side proxy for Supabase Storage
 * ═══════════════════════════════════════════════════════════════════
 * Handles image uploads for social media comments.
 * Uses service role key to bypass storage RLS.
 * Returns the public URL of the uploaded image.
 * ═══════════════════════════════════════════════════════════════════
 */

import { IncomingForm } from 'formidable';
import fs from 'fs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
// 2026-07-29: this handler calls getServerUserWithFallback (line ~46) but the
// import was missing, so every comment-image upload threw ReferenceError at
// runtime on top of the wrong bucket name below. Restore the canonical import.
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { validateUploadBuffer, stripImageExif } from '../../../src/lib/security/uploadValidation.mjs';

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    requireServiceRoleKey('social/upload-comment-image')
  );
}

export const config = {
  api: {
    bodyParser: false, // Required for multipart form data
  },
};

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const sb = getSupabase();

    // Verify JWT — extract user ID for path scoping
    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, sb);
    const authData = { user: authUser };
    if (authErr || !authData?.user) {
      return res.status(401).json({ error: 'Invalid auth token' });
    }
    const userId = authData.user.id;

    const form = new IncomingForm({
      maxFileSize: MAX_FILE_SIZE,
      keepExtensions: true,
    });

    const [, files] = await new Promise((resolve, reject) => {
      form.parse(req, (err, fields, files) => {
        if (err) reject(err);
        else resolve([fields, files]);
      });
    });

    const file = files.image?.[0] || files.image;
    if (!file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    let uploadBuffer;
    let verifiedMime;
    let ext;
    try {
      if (file.size > MAX_FILE_SIZE) {
        return res.status(413).json({ error: 'File too large. Maximum 5MB.' });
      }
      const rawBuffer = fs.readFileSync(file.filepath);
      const validation = validateUploadBuffer(rawBuffer, {
        declaredMime: file.mimetype || '',
        fileName: file.originalFilename || '',
        allowedMimes: ALLOWED_TYPES,
        maxBytes: MAX_FILE_SIZE,
      });
      if (!validation.ok) {
        return res.status(validation.status || 400).json({
          error: validation.error || 'Invalid file type. Allowed: JPEG, PNG, GIF, WebP',
          code: validation.code,
        });
      }
      verifiedMime = validation.mime;
      ext = validation.ext;
      const cleaned = await stripImageExif(rawBuffer, verifiedMime);
      uploadBuffer = cleaned.buffer;
    } finally {
      try { fs.unlinkSync(file.filepath); } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
    }

    const rand = Math.random().toString(36).slice(2, 8);
    const path = `comment-images/${userId}/${Date.now()}_${rand}.${ext}`;

    const { error: uploadErr } = await sb.storage
      .from('social-media')
      .upload(path, uploadBuffer, {
        contentType: verifiedMime,
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadErr) {
      console.warn('[CommentUpload] Storage error:', uploadErr);
      return res.status(500).json({ error: 'Upload failed' });
    }

    const { data: { publicUrl } } = sb.storage
      .from('social-media')
      .getPublicUrl(path);

    return res.status(200).json({ success: true, url: publicUrl });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[CommentUpload] Error:', err);
    return res.status(500).json({ error: 'Upload failed' });
  }
}
