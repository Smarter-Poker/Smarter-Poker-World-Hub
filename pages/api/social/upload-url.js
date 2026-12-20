/**
 * Social Media Signed Upload URL API — Direct-to-Supabase uploads
 *
 * POST /api/social/upload-url
 *   Body JSON: { fileName, fileSize, mimeType, folder?, prefix? }
 *
 * Returns: { success: true, signedUrl, token, publicUrl, path }
 *
 * The client uses the signed URL to upload the file directly to Supabase Storage,
 * completely bypassing Vercel's serverless function body size limits.
 * This enables uploads of large video files (200MB+).
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../src/lib/auth-middleware';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { UPLOAD_URL_LIMIT } from '../../../src/lib/social/uploadUrlBudget.mjs';
import { MESSENGER_MEDIA_BUCKET, messengerMediaObjectPath, messengerMediaStoredUrl } from '../../../src/lib/messenger/privateMessengerMedia.mjs';
import { validateUploadMetadata } from '../../../src/lib/security/uploadValidation.mjs';

// The folders a browser may file an upload under (2026-12-11, security lane
// X3). The folder used to be any client string, so a value with a "/" shifted
// the caller's id out of the second segment the storage folder rules read
// (and into a third). The server now picks the path: <folder>/<caller id>/<file>
// with the folder from this list, and refuses anything else.
export const UPLOAD_FOLDERS = Object.freeze([
    'photos', 'videos', 'audio',            // defaults by media type
    'avatars', 'club-posts', 'messenger-wallpapers', 'notices',
    'reels', 'social-pages', 'stories', 'thumbnails', 'video-covers',
]);

/**
 * The storage path for an upload, or null when the folder is not allowed.
 * The caller's id is always the second segment (the stories bucket and the
 * social-media folder rules both read it there); nothing the client sends can
 * move it.
 */
export function uploadStoragePath({ bucket, folder, isVideo, isAudio, userId, uniqueName }) {
    if (!userId || !uniqueName) return null;
    const requested = folder === undefined || folder === null || folder === '' ? null : folder;
    if (requested !== null && (typeof requested !== 'string' || !UPLOAD_FOLDERS.includes(requested))) return null;
    if (bucket === 'stories') {
        if (requested !== null && requested !== 'stories') return null;
        return `stories/${userId}/${uniqueName}`;
    }
    const chosen = requested || (isVideo ? 'videos' : isAudio ? 'audio' : 'photos');
    return `${chosen}/${userId}/${uniqueName}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Is this account a participant of the conversation (the same two tables the storage policy reads)? */
async function isConversationParticipant(db, conversationId, userId) {
    const [social, messenger] = await Promise.all([
        db.from('social_conversation_participants').select('conversation_id')
            .eq('conversation_id', conversationId).eq('user_id', userId).limit(1),
        db.from('messenger_participants').select('conversation_id')
            .eq('conversation_id', conversationId).eq('user_id', userId).limit(1),
    ]);
    if (social.error && messenger.error) throw new Error('participant lookup failed');
    return (Array.isArray(social.data) && social.data.length > 0)
        || (Array.isArray(messenger.data) && messenger.data.length > 0);
}

// Bucket allowlist — NEVER trust client blindly
const ALLOWED_BUCKETS = ['social-media', 'stories'];
const DEFAULT_BUCKET = 'social-media';

const MAX_VIDEO_SIZE = 5 * 1024 * 1024 * 1024; // 5GB — Supabase Pro max (social-media bucket)
const MAX_STORY_VIDEO_SIZE = 50 * 1024 * 1024; // 50MB — stories bucket config
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;        // 10MB for images

const ALLOWED_TYPES = [
    'image/png', 'image/jpeg', 'image/gif', 'image/webp', // svg removed: stored-XSS vector on the public bucket

    // iPhone Photos default formats — accepted at the bucket layer 2026-04-29.
    // NOTE: render natively on Safari/iOS but NOT on Chrome/Firefox desktop.
    // Server-side conversion to JPEG is a follow-up in .memory/SUMMARY.md.
    'image/heic', 'image/heif',
    'video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo',
    'video/x-m4v', 'video/3gpp', 'video/3gpp2', 'video/hevc',
    'video/x-matroska',
    'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav',
    'audio/x-m4a', 'audio/aac',
    'application/pdf', 'text/csv', 'text/plain',
];

// Fallback MIME sniffer — iOS Photo Library sometimes returns empty file type
const EXT_MIME_MAP = {
    mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v',
    avi: 'video/x-msvideo', webm: 'video/webm',
    '3gp': 'video/3gpp', '3g2': 'video/3gpp2',
    hevc: 'video/hevc', mkv: 'video/x-matroska',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', webp: 'image/webp',
    heic: 'image/heic', heif: 'image/heif',  // iPhone Photos
    // Audio
    webm_audio: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg',
    m4a: 'audio/x-m4a', aac: 'audio/aac', wav: 'audio/wav',
    // Club Notice Board & Document Attachments
    pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain',
};

function sniffMimeFromExt(fileName) {
    const ext = (fileName || '').split('.').pop().toLowerCase();
    return EXT_MIME_MAP[ext] || null;
}


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('social/upload-url');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      // The cap is computed from what one post and one person's single
      // uploads ask for (uploadUrlBudget.mjs), not the generic upload cap,
      // which a post with several videos is built to exceed.
      if (!applyRateLimit(req, res, UPLOAD_URL_LIMIT)) return;
    }

      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'POST only' });
      }

      const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
      const serviceKey = requireServiceRoleKey('social/upload-url');

      if (!supabaseUrl) {
          return res.status(500).json({ success: false, error: 'Server configuration error' });
      }


      // ── Auth: verify JWT identity ──
      const user = await requireAuth(req, res);
      if (!user) return;

      try {
          const { fileName, fileSize, folder } = req.body || {};
          // SECURITY: Always use the authenticated user's ID as the storage prefix.
          // Never trust the client-supplied prefix — it could spoof another user's namespace.
          const prefix = user.id;
          // Bucket: strict allowlist — default to social-media
          const requestedBucket = req.body?.bucket || DEFAULT_BUCKET;
          const isMessengerAttachment = requestedBucket === MESSENGER_MEDIA_BUCKET;
          const BUCKET = isMessengerAttachment
              ? MESSENGER_MEDIA_BUCKET
              : (ALLOWED_BUCKETS.includes(requestedBucket) ? requestedBucket : DEFAULT_BUCKET);
          // mimeType may be empty from iOS Photo Library — sniff from extension as fallback
          let mimeType = (req.body?.mimeType || '').split(';')[0].trim(); // strip codec suffix
          if (!mimeType && fileName) mimeType = sniffMimeFromExt(fileName) || '';
          // If client sent generic octet-stream (iOS fallback), try to upgrade via extension
          if (mimeType === 'application/octet-stream' && fileName) {
              const sniffed = sniffMimeFromExt(fileName);
              if (sniffed) mimeType = sniffed;
          }

          if (!fileName || !fileSize || !mimeType) {
              return res.status(400).json({ success: false, error: 'Missing required fields: fileName, fileSize, mimeType' });
          }

          // Validate file type, dangerous extensions (SVG/HTML/JS), and size cap
          const isVideo = mimeType.startsWith('video/');
          const isAudio = mimeType.startsWith('audio/');
          // Stories bucket has a 50MB hard cap (Supabase bucket config)
          const maxSize = isVideo
              ? (BUCKET === 'stories' ? MAX_STORY_VIDEO_SIZE : MAX_VIDEO_SIZE)
              : isAudio
              ? 25 * 1024 * 1024  // 25MB for audio files
              : MAX_IMAGE_SIZE;

          const metaCheck = validateUploadMetadata({
              fileName,
              fileSize,
              mimeType,
              allowedMimes: ALLOWED_TYPES,
              maxBytes: maxSize,
          });
          if (!metaCheck.ok) {
              return res.status(metaCheck.status || 400).json({
                  success: false,
                  code: metaCheck.code,
                  error: metaCheck.error,
              });
          }


          // Build storage path
          // AUDIT-MAX-4 (2026-05-03 Pass 2 finding): Date.now() alone is NOT
          // collision-free; a 6-char random suffix keeps two same-millisecond
          // uploads of one name from overwriting each other (upsert: true).
          let storagePath;
          if (isMessengerAttachment) {
              // 2026-12-11 (security lane X3): a Messenger attachment is
              // private. It goes to messenger_media under its conversation,
              // which the participant storage policy guards, and only a
              // participant of that conversation is given an upload token.
              const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';
              if (!UUID_RE.test(conversationId)) {
                  return res.status(400).json({ success: false, error: 'A Conversation Is Required' });
              }
              let participant = false;
              try {
                  participant = await isConversationParticipant(getSupabase(), conversationId, user.id);
              } catch (_lookupError) {
                  return res.status(503).json({ success: false, error: 'Could Not Check The Conversation' });
              }
              if (!participant) {
                  return res.status(403).json({ success: false, error: 'Not A Participant In This Conversation' });
              }
              storagePath = messengerMediaObjectPath(conversationId, fileName);
          } else {
              const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
              const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
              storagePath = uploadStoragePath({ bucket: BUCKET, folder, isVideo, isAudio, userId: prefix, uniqueName });
              if (!storagePath) {
                  return res.status(400).json({ success: false, error: 'Upload Folder Not Allowed' });
              }
          }

          // Create a presigned upload token. { upsert: true } makes the token's
          // claim match the client's `x-upsert: true` header so retries to the
          // same path don't fail with "Asset already exists" after a partial
          // upload. createSignedUploadUrl returns BOTH a single-shot signedUrl
          // (for small-file PUT, used by thumbnailUploader) and a token (used
          // as x-signature on the TUS resumable path for videos/large files).
          const { data: signData, error: signError } = await getSupabase().storage
              .from(BUCKET)
              .createSignedUploadUrl(storagePath, { upsert: true });

          if (signError) {
              console.warn('[Upload-URL API] Signed URL error:', signError.message);
              return res.status(500).json({ success: false, error: 'Failed to create upload token: ' + signError.message });
          }

          // A private attachment has no public URL: the message stores the
          // object's authenticated address and every reader signs it.
          const publicUrl = isMessengerAttachment
              ? null
              : getSupabase().storage.from(BUCKET).getPublicUrl(storagePath)?.data?.publicUrl;
          const storedUrl = isMessengerAttachment ? messengerMediaStoredUrl(supabaseUrl, storagePath) : publicUrl;

          // TUS endpoint — direct storage hostname required for large files (bypasses API gateway)
          const tusEndpoint = supabaseUrl.includes('.supabase.co')
              ? supabaseUrl.replace('.supabase.co', '.storage.supabase.co') + '/storage/v1/upload/resumable'
              : `${supabaseUrl}/storage/v1/upload/resumable`;

          return res.status(200).json({
              success: true,
              tusEndpoint,
              token: signData.token,         // presigned token — used as x-signature on TUS chunks
              signedUrl: signData.signedUrl, // single-shot PUT URL — used by thumbnailUploader for small files
              path: storagePath,
              publicUrl,
              storedUrl,
              type: isVideo ? 'video' : isAudio ? 'audio' : 'photo',
              bucket: BUCKET,
          });

      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('[Upload-URL API] Error:', err.message);
          return res.status(500).json({ success: false, error: 'Upload URL generation failed: ' + err.message });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
