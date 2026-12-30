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

// Remove the white backdrop: everything joined to an edge, then backdrop the
// character closes in (inside a horn, between an arm and the body). Global
// white-keying used to cut holes through eyes, teeth and clothes, and edge-only
// removal left white patches in the loops (2026-12-30), so a closed area goes
// only when it is as flat and as bright as the backdrop. Polished metal and
// white cloth carry shading and stay.
export async function cutout(input) {
  const { data, info: { width, height } } = await sharp(input, { limitInputPixels: 4096 ** 2 })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (Math.min(width, height) < 128) return null;
  const area = width * height;
  const queue = new Uint32Array(area);
  const visited = new Uint8Array(area);
  const low = i => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const spread = i => Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) - low(i);
  const matte = i => data[i * 4 + 3] <= 16 || (low(i) >= 216 && spread(i) <= 24);
  const flat = i => low(i) >= 244 && spread(i) <= 8;

  // Visits each pixel at most once per map. Returns how many joined the seeds.
  function flood(seeds, map, accepts) {
    let tail = 0;
    const visit = i => {
      if (map[i] || !accepts(i)) return;
      map[i] = 1;
      queue[tail++] = i;
    };
    for (const seed of seeds) visit(seed);
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      if (i % width) visit(i - 1);
      if (i % width < width - 1) visit(i + 1);
      if (i >= width) visit(i - width);
      if (i + width < area) visit(i + width);
    }
    return tail;
  }

  const edge = [];
  for (let x = 0; x < width; x++) edge.push(x, area - width + x);
  for (let y = 0; y < height; y++) edge.push(y * width, y * width + width - 1);
  flood(edge, visited, matte);

  // Measured on 44 portraits the live model returned: closed backdrop averages
  // 251.5+ with a deviation under 2.25. Highlights are darker or uneven.
  const looked = Uint8Array.from(visited);
  const trapped = [];
  for (let i = 0; i < area; i++) {
    if (looked[i] || low(i) < 248 || !flat(i)) continue;
    const size = flood([i], looked, flat);
    if (size < area * 0.0009) continue;
    let sum = 0, squares = 0;
    for (let k = 0; k < size; k++) {
      const value = low(queue[k]);
      sum += value;
      squares += value * value;
    }
    const mean = sum / size;
    const deviation = Math.sqrt(Math.max(0, squares / size - mean * mean));
    if (deviation <= 2.25 && mean >= (size >= area * 0.0015 ? 251.5 : 252.3)) trapped.push(i);
  }
  flood(trapped, visited, matte);

  // The two pixels beside removed backdrop are part white. Take the white out
  // so no pale outline shows on a dark table.
  let rim = visited;
  for (let pass = 0; pass < 2; pass++) {
    const next = Uint8Array.from(rim);
    for (let i = 0; i < area; i++) {
      if (rim[i]) continue;
      const x = i % width;
      if (!((x && rim[i - 1]) || (x < width - 1 && rim[i + 1])
        || (i >= width && rim[i - width]) || (i + width < area && rim[i + width]))) continue;
      next[i] = 1;
      if (low(i) <= 128 || spread(i) > 60) continue;
      const alpha = Math.max(0.05, (255 - low(i)) / 127);
      for (let c = 0; c < 3; c++) {
        data[i * 4 + c] = Math.max(0, Math.min(255, Math.round((data[i * 4 + c] - 255 * (1 - alpha)) / alpha)));
      }
      data[i * 4 + 3] = Math.round(data[i * 4 + 3] * alpha);
    }
    rim = next;
  }
  for (let i = 0; i < area; i++) if (visited[i]) data[i * 4 + 3] = 0;

  // Club Arena decodes at 64x64 and requires >=16% transparent area,
  // >=5% subject and >=3.5% open space on each side of the head. Reserve
  // margin for browser downsampling and reject solid or framed portraits.
  const measure = async image => {
    const sample = await image.clone().resize(64, 64, { fit: 'fill' }).raw().toBuffer();
    let clear = 0, solid = 0, left = 0, right = 0;
    for (let i = 0; i < 4096; i++) {
      const alpha = sample[i * 4 + 3];
      if (alpha >= 192) solid++;
      if (alpha > 16) continue;
      clear++;
      if (i < 2048 && i % 64 < 16) left++;
      if (i < 2048 && i % 64 >= 48) right++;
    }
    return { clear: clear / 4096, solid: solid / 4096, side: Math.min(left, right) / 4096 };
  };
  const passes = m => m.clear >= 0.18 && m.solid >= 0.06 && m.side >= 0.04;

  const frame = sharp(data, { raw: { width, height, channels: 4 } });
  const found = await measure(frame);
  if (passes(found)) return frame.png({ compressionLevel: 7 }).toBuffer();
  // A wide character whose backdrop came away cleanly only lacks room beside
  // its head. Give it room. Both sides must already be open, so scenery, a
  // frame or a solid photograph is still refused.
  if (found.clear < 0.12 || found.solid < 0.06 || found.side < 0.005) return null;
  const margin = Math.ceil(width * 0.14);
  const widened = await frame.extend({
    left: margin, right: margin, top: 0, bottom: 0, background: { r: 0, g: 0, b: 0, alpha: 0 },
  }).png({ compressionLevel: 7 }).toBuffer();
  return passes(await measure(sharp(widened))) ? widened : null;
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
