/**
 * /api/poker/venue-photos
 * GET  ?venue_id= : the approved photos of one room, for anybody. ?listing_id= : of one public poker night.
 * POST multipart (venue_id, photo): a signed-in player's photo. It waits for the
 * owner at /admin/venue-reports#photos and is shown to nobody before then.
 */
import fs from 'node:fs';
import { IncomingForm } from 'formidable';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS, durableRateLimitAllows } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { validateUploadBuffer, stripImageExif } from '../../../src/lib/security/uploadValidation.mjs';
import { addGamePhoto, addPhoto, PHOTO_MAX_BYTES, PHOTO_TYPES, PHOTOS_A_DAY, shownGamePhotos, shownPhotos, venueNumber } from '../../../src/lib/poker-near-me/venuePhotos.mjs';

import { isId } from '../../../src/lib/home-games/importServer.mjs';

export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  const fail = (code, error) => res.status(code).json({ success: false, error });
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return fail(405, 'Method Not Allowed'); }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return undefined;
  let file = null;
  try {
    const db = getServiceSupabase();
    if (req.method === 'GET') {
      const venueId = venueNumber(req.query.venue_id);
      const game = !venueId && isId(req.query.listing_id) ? req.query.listing_id : null;
      if (!venueId && !game) return fail(400, 'Choose A Room');
      const photos = await (game ? shownGamePhotos(db, game) : shownPhotos(db, venueId));
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      return res.status(200).json({ success: true, photos });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    const { user } = await getServerUserWithFallback(req, db);
    if (!user?.id) return fail(401, 'Sign In To Add A Photo');
    const form = new IncomingForm({ maxFileSize: PHOTO_MAX_BYTES, maxFiles: 1, multiples: false });
    let fields; let files;
    try { [fields, files] = await form.parse(req); } catch { return fail(413, 'This Photo Is Too Large. Choose One Under 4 MB.'); }
    file = [files?.photo].flat()[0];
    const venueId = venueNumber([fields?.venue_id].flat()[0]);
    const listingId = [fields?.listing_id].flat()[0];
    const game = !venueId && isId(listingId) ? listingId : null;
    if ((!venueId && !game) || !file) return fail(400, 'Choose A Room And A Photo');
    const raw = fs.readFileSync(file.filepath);
    const checked = validateUploadBuffer(raw, { declaredMime: file.mimetype || '', fileName: file.originalFilename || '', allowedMimes: PHOTO_TYPES, maxBytes: PHOTO_MAX_BYTES });
    if (!checked.ok) return fail(400, 'Choose A JPEG, PNG Or WebP Photo Under 4 MB');
    // A phone writes where it stood into the picture. Not cleaned is not kept.
    const clean = await stripImageExif(raw, checked.mime);
    if (!clean.stripped) return fail(422, 'This Photo Could Not Be Read. Choose Another.');
    if (!await durableRateLimitAllows(db, { key: `pnm-venue-photo:${user.id}`, max: PHOTOS_A_DAY, windowSeconds: 86400 })) return fail(429, 'You Have Added Enough Photos For Today');
    const photo = { userId: user.id, buffer: clean.buffer, mime: checked.mime, ext: checked.ext };
    const saved = await (game ? addGamePhoto(db, { listingId: game, ...photo }) : addPhoto(db, { venueId, ...photo }));
    return saved.error ? fail(saved.code, saved.error) : res.status(201).json({ success: true, id: saved.id });
  } catch (error) {
    console.error('[venue-photos]', error?.code || error?.message);
    return fail(500, req.method === 'GET' ? 'Photos Could Not Be Loaded' : 'Your Photo Was Not Saved. Try Again.');
  } finally {
    if (file?.filepath) try { fs.unlinkSync(file.filepath); } catch { /* already gone */ }
  }
}
