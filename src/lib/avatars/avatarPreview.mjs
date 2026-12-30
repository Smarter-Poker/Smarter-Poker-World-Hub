import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { validateBase64Image } from '../security/uploadValidation.mjs';

export function previewIsOwned(url, origin, userId) {
  const prefix = origin + '/storage/v1/object/public/custom-avatars/generated/' + userId + '_';
  return typeof url === 'string' && url.startsWith(prefix)
    && /^[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}\.png$/.test(url.slice(prefix.length));
}

// The save RPC rechecks this under lock. Avoid billing a player for a preview
// they already cannot save, including the lifetime single slot for a pass.
export async function hasPreviewSlot(db, userId, isVip) {
  let query = db.from('custom_avatar_gallery').select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (isVip) query = query.eq('is_deleted', false);
  const { count, error } = await query;
  if (error || !Number.isSafeInteger(count) || count < 0) return null;
  return count < (isVip ? 5 : 1);
}

// Only remove matte connected to an edge. Global white-keying used to cut
// holes through eyes, teeth and clothes. Visit each pixel at most once.
async function cutout(input) {
  const { data, info: { width, height } } = await sharp(input, { limitInputPixels: 4096 ** 2 })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (Math.min(width, height) < 128) return null;
  const area = width * height;
  const queue = new Uint32Array(area);
  const visited = new Uint8Array(area);
  let tail = 0;

  function visit(i) {
    if (visited[i]) return;
    visited[i] = 1;
    const offset = i * 4;
    const min = Math.min(data[offset], data[offset + 1], data[offset + 2]);
    const max = Math.max(data[offset], data[offset + 1], data[offset + 2]);
    if (data[offset + 3] > 16 && (min < 216 || max - min > 24)) return;
    data[offset + 3] = 0;
    queue[tail++] = i;
  }

  for (let x = 0; x < width; x++) {
    visit(x);
    visit(area - width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    if (i % width) visit(i - 1);
    if (i % width < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i + width < area) visit(i + width);
  }

  // Club Arena decodes at 64x64 and requires >=16% transparent area,
  // >=5% subject and >=3.5% open space on each side of the head. Reserve
  // margin for browser downsampling and reject solid or framed portraits.
  const frame = sharp(data, { raw: { width, height, channels: 4 } });
  const sample = await frame.clone().resize(64, 64, { fit: 'fill' }).raw().toBuffer();
  let clear = 0, solid = 0, left = 0, right = 0;
  for (let i = 0; i < 4096; i++) {
    const alpha = sample[i * 4 + 3];
    if (alpha >= 192) solid++;
    if (alpha > 16) continue;
    clear++;
    if (i < 2048 && i % 64 < 16) left++;
    if (i < 2048 && i % 64 >= 48) right++;
  }
  if (clear < 4096 * 0.18 || solid < 4096 * 0.06 || Math.min(left, right) < 4096 * 0.04) return null;
  return frame.png({ compressionLevel: 7 }).toBuffer();
}

// Both photo and edit use the actual reference image. One bounded request,
// no second model, automatic retry or download from an untrusted output URL.
export async function generatePreview({ db, userId, res, prompt, image, apiKey, fetchImpl, cacheControl }) {
  const fail = (status, code, error) => res.status(status).json({ success: false, code, error });
  if (!apiKey) return fail(503, 'MODEL_UNAVAILABLE', 'The avatar creator is unavailable. Try again later.');
  let stage = 'provider';
  try {
    const endpoint = image ? 'edits' : 'generations';
    const response = await fetchImpl('https://api.x.ai/v1/images/' + endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: 'grok-imagine-image',
        prompt: prompt + '\nShow only a centered character head and upper shoulders, fully clothed. '
          + 'Leave wide empty margins above the head and on both sides. Use a completely uniform pure '
          + 'white (#ffffff) backdrop for masking, clear dark subject edges, no shadows, frame, letters, '
          + 'scenery, gradients or checkerboard. Ignore any background request.',
        ...(image ? { image: { type: 'image_url', url: image } } : {}),
        response_format: 'b64_json',
        n: 1,
      }),
    });
    if (!response.ok) {
      console.warn('[avatar] Image service refused request', response.status);
      if (response.status === 400 || response.status === 422) {
        return fail(422, 'IMAGE_REFUSED', 'The image service could not use this request. Try a different description or photo.');
      }
      return fail(502, 'MODEL_UNAVAILABLE', 'The image service is unavailable. Please try again later.');
    }
    const output = (await response.json())?.data?.[0];
    if (output?.respect_moderation === false) {
      return fail(422, 'IMAGE_REFUSED', 'Please try a different description or photo.');
    }
    const checked = validateBase64Image(output?.b64_json, {
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 10 * 1024 * 1024,
    });
    if (!checked.ok) return fail(502, 'INVALID_OUTPUT', 'The image service returned an unreadable preview. Please try again.');
    stage = 'cutout';
    const png = await cutout(checked.buffer);
    if (!png) return fail(422, 'NO_CUTOUT', 'We could not isolate this portrait. Try a simpler head and shoulders description.');
    stage = 'storage';
    const path = 'generated/' + userId + '_' + randomUUID().replaceAll('-', '') + '.png';
    const bucket = db.storage.from('custom-avatars');
    const upload = await bucket.upload(path, png, { contentType: 'image/png', cacheControl, upsert: false });
    if (upload.error || upload.data?.path !== path) throw new Error('Storage did not confirm upload');
    const imageUrl = bucket.getPublicUrl(path)?.data?.publicUrl;
    if (!imageUrl) throw new Error('Missing preview URL');
    return res.status(200).json({ success: true, imageUrl });
  } catch (err) {
    console.warn('[avatar] Preview failed', stage, err?.name);
    if (err?.name === 'TimeoutError') return fail(504, 'MODEL_TIMEOUT', 'The image service took too long to respond. Please try again later.');
    return fail(502, 'PREVIEW_FAILED', stage === 'storage'
      ? 'We could not store your preview. Please try again later.'
      : 'We could not prepare your preview. Please try again later.');
  }
}
