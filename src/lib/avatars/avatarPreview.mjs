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

// HEAD AND SHOULDERS (2026-12-30). A full-length photo comes back as a figure to
// the fists, so the face is tiny at a table. Returns the height to keep. Both
// signs are required, because one alone cut a mask or a horn: the figure is much
// taller than wide, and a neck sits a fifth to two fifths of the way down. Of 61
// live pictures that is the four full figures and nothing else.
export function keptHeight(solid, wide, tall) {
  if (tall < wide * 1.35) return tall;
  // The width of the head's own run on each row, so a sword or an ear is not it.
  const widths = [];
  let centre = -1;
  for (let y = 0; y < tall; y++) {
    let best = null;
    // A small opening inside the figure does not end its run.
    for (let x = 0, from = -1, last = -1; x <= wide; x++) {
      if (x < wide && solid(x, y)) { if (from < 0) from = x; last = x; continue; }
      if (from < 0 || (x < wide && x - last <= wide * 0.05)) continue;
      const run = last - from + 1, middle = (from + last) / 2;
      const gap = centre < 0 ? -run : centre >= from && centre <= last ? 0 : Math.abs(middle - centre);
      if (!best || gap < best.gap) best = { gap, width: run, middle };
      from = -1;
    }
    widths.push(best?.width ?? 0);
    if (best && y < tall * 0.25) centre = centre < 0 ? best.middle : centre * 0.9 + best.middle * 0.1;
  }
  let head = 0, headAt = 0;
  for (let y = 0; y < tall; y++) {
    if (widths[y] > head) { head = widths[y]; headAt = y; }
    if (widths[y] > head * 0.75) continue;
    const shoulders = widths.findIndex((w, at) => at > y && w > head * 1.25);
    if (shoulders < 0) return tall;
    let neck = headAt;
    for (let at = headAt; at < shoulders; at++) if (widths[at] < widths[neck]) neck = at;
    if (neck < tall * 0.2 || neck > tall * 0.42 || head < wide * 0.25) return tall;
    return Math.min(tall, Math.round(Math.max(wide * 1.02, neck * 2)));
  }
  return tall;
}

// Every finished portrait is a square this many pixels wide.
const TABLE_FRAME = 1024;

// A CARD OR A PIECE OF THE ROOM IS A BACKGROUND (2026-12-30). A photo came back
// as a framed playing card, and later with blocks of the room around the figure:
// clear at the corners, so the open-space checks passed. Scenery ends in long
// level or upright lines and a character does not. Share of the outline lying in
// straight runs of 16 pixels or more: three bad pictures 0.55 to 0.77, 51 good
// ones 0.27 at most. The cut-off chest at the bottom is not counted.
async function hasSceneryEdges(png) {
  const { data, info: { width: w, height: h } } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const solid = (x, y) => data[(y * w + x) * 4 + 3] > 60;
  let top = h, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { top = Math.min(top, y); bottom = y; break; }
  let outline = 0, straight = 0;
  const line = (length, crosses) => {
    let run = 0;
    for (let i = 0; i <= length; i++) {
      if (i < length && crosses(i)) { run++; continue; }
      outline += run;
      if (run >= 16) straight += run;
      run = 0;
    }
  };
  for (let y = top; y < bottom - 12; y++) line(w, x => solid(x, y) !== solid(x, y + 1));
  for (let x = 8; x < w - 9; x++) line(bottom - top + 1, i => solid(x, top + i) !== solid(x + 1, top + i));
  return straight > outline * 0.4;
}

// Remove the white backdrop: everything joined to an edge, then backdrop the
// character closes in (inside a horn, between an arm and the body). Global
// white-keying used to cut holes through eyes, teeth and clothes, and edge-only
// removal left white patches in the loops (2026-12-30), so a closed area goes
// only when it is as flat and as bright as the backdrop. Polished metal and
// white cloth carry shading and stay.
export async function cutout(input, why = {}) {
  const refuse = reason => { why.reason = reason; return null; };
  const { width: givenWidth, height: givenHeight } = await sharp(input, { limitInputPixels: 4096 ** 2 }).metadata();
  if (Math.min(givenWidth, givenHeight) < 128) return refuse('too_small');
  // The model can leave a line one pixel wide down the side of its picture. It
  // counted as the character, and the head was drawn half way down the frame.
  const rim = Math.ceil(Math.min(givenWidth, givenHeight) * 0.006);
  const { data, info: { width, height } } = await sharp(input, { limitInputPixels: 4096 ** 2 })
    .extract({ left: rim, top: rim, width: givenWidth - rim * 2, height: givenHeight - rim * 2 })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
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

  // Measured on 155 closed white areas in 48 live portraits: a gap ends sharply
  // at the character, while a highlight fades out, is a thin line, or is
  // uneven. Four pixels past the border of a gap the picture is no longer pale.
  const looked = Uint8Array.from(visited);
  const trapped = [];
  for (let i = 0; i < area; i++) {
    if (looked[i] || low(i) < 248 || !flat(i)) continue;
    const size = flood([i], looked, flat);
    if (size < area * 0.0002) continue;
    let sum = 0, squares = 0, border = 0, crossed = 0, sharp = 0, ends = 0;
    for (let k = 0; k < size; k++) {
      const at = queue[k];
      const value = low(at);
      sum += value;
      squares += value * value;
      for (const step of [1, -1, width, -width]) {
        const next = at + step;
        if (next >= 0 && next < area && flat(next)) continue;
        border++;
        const past = at + step * 4;
        if (past < 0 || past >= area) continue;
        crossed++;
        if (low(past) < 190) sharp++;
        if (low(past) < 226) ends++;
      }
    }
    const mean = sum / size;
    const deviation = Math.sqrt(Math.max(0, squares / size - mean * mean));
    const cliff = sharp / Math.max(1, crossed);
    const thick = size / Math.max(1, border);
    // The last two cases are gaps beside pale fur or a bright rim, such as the
    // forehead under a crown or the space above an ear. No highlight measured is broad, flat and sharp.
    if ((cliff >= 0.92 && thick >= 2.1 && deviation <= 2.4)
      || (cliff >= 0.86 && thick >= 1.8 && deviation <= 2.15 && mean >= 252.3)
      || (cliff >= 0.7 && thick >= 4.6 && deviation <= 2.1)
      || (ends / Math.max(1, crossed) >= 0.93 && thick >= 3.2 && deviation <= 2.45)) trapped.push(i);
  }
  flood(trapped, visited, matte);

  // The two pixels beside removed backdrop are part white. How much is read
  // from the character's own colour just inside, so neither a dark coat nor
  // pale fur keeps an outline. Coloured light on an edge is left alone.
  const source = Uint8Array.from(data);
  const shade = i => Math.min(source[i * 4], source[i * 4 + 1], source[i * 4 + 2]);
  let faded = visited;
  for (let pass = 0; pass < 2; pass++) {
    const next = Uint8Array.from(faded);
    for (let i = 0; i < area; i++) {
      if (faded[i]) continue;
      const x = i % width, y = (i - x) / width;
      if (!((x && faded[i - 1]) || (x < width - 1 && faded[i + 1])
        || (y && faded[i - width]) || (y < height - 1 && faded[i + width]))) continue;
      next[i] = 1;
      if (spread(i) > 60) continue;
      let inside = shade(i);
      for (let v = Math.max(0, y - 3); v <= Math.min(height - 1, y + 3); v++) {
        for (let u = Math.max(0, x - 3); u <= Math.min(width - 1, x + 3); u++) {
          const at = v * width + u;
          if (!visited[at] && shade(at) < inside) inside = shade(at);
        }
      }
      if (shade(i) - inside < 12) continue;
      const alpha = Math.max(0.05, (255 - shade(i)) / (255 - inside));
      for (let c = 0; c < 3; c++) {
        data[i * 4 + c] = Math.max(0, Math.min(255, Math.round((source[i * 4 + c] - 255 * (1 - alpha)) / alpha)));
      }
      data[i * 4 + 3] = Math.round(source[i * 4 + 3] * alpha);
    }
    faded = next;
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

  // Judge the picture the model drew, so a frame, scenery or a solid photograph
  // cannot pass because of the room added below.
  const drawn = { raw: { width, height, channels: 4 } };
  const whole = await measure(sharp(data, drawn));
  if (whole.clear < 0.12 || whole.solid < 0.04 || whole.side < 0.005) return refuse('background');

  // THE TABLE FRAME. Club Arena shows a new portrait as a square with the crown
  // near the top and draws its upper three quarters (generatedPortrait.ts). The
  // model answers in any shape, and a wide one was stretched at the table.
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let i = 0; i < area; i++) {
    if (data[i * 4 + 3] <= 16) continue;
    const x = i % width, y = (i - x) / width;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const wide = x1 - x0 + 1, full = y1 - y0 + 1;
  const tall = keptHeight((x, y) => data[((y0 + y) * width + x0 + x) * 4 + 3] > 60, wide, full);
  const subject = await sharp(data, drawn)
    .extract({ left: x0, top: y0, width: wide, height: tall }).png().toBuffer();
  const crown = Math.round(TABLE_FRAME * 0.06);
  const room = TABLE_FRAME - crown;
  // Shoulders the picture cut off run to the side of the frame; a complete
  // silhouette keeps air around it. Step down until the head has open sides.
  const cut = x0 <= 2 || x1 >= width - 3;
  for (const fill of cut ? [1, 0.94, 0.86, 0.78] : [0.92, 0.84, 0.76]) {
    const scale = Math.min(TABLE_FRAME * fill / wide,
      cut ? Infinity : room * (y1 >= height - 3 || tall < full ? 1.2 : 0.97) / tall);
    const w = Math.max(1, Math.round(wide * scale));
    const h = Math.max(1, Math.round(tall * scale));
    const body = await sharp(await sharp(subject).resize(w, h, { fit: 'fill' }).png().toBuffer())
      .extract({ left: 0, top: 0, width: w, height: Math.min(h, room) }).png().toBuffer();
    const png = await sharp({ create: { width: TABLE_FRAME, height: TABLE_FRAME, channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: body, left: Math.floor((TABLE_FRAME - w) / 2), top: crown }])
      .png({ compressionLevel: 7 }).toBuffer();
    if (passes(await measure(sharp(png)))) return await hasSceneryEdges(png) ? refuse('scenery') : png;
  }
  return refuse('no_open_sides');
}

// Both photo and edit use the actual reference image. One bounded request,
// no second model, automatic retry or download from an untrusted output URL.
export async function generatePreview({ db, userId, res, prompt, image, apiKey, fetchImpl, cacheControl }) {
  // A FAILED TRY IS COUNTED (2026-12-30). A refused picture used one of the
  // player's tries and left no trace anywhere. It is written where the daily
  // digest already reads player errors: the reason only, never the description
  // or the photo, and a failed write never changes the player's answer.
  const fail = async (status, code, error, reason = code) => {
    try {
      const { error: missed } = await db.from('client_error_events').insert({
        user_id: userId, occurred_at: new Date().toISOString(), code: 'AVATAR_' + code,
        source: image ? 'avatar.preview.photo' : 'avatar.preview.text', message: String(reason).slice(0, 200),
      });
      if (missed) throw missed;
    } catch { console.warn('[avatar] Preview failure not recorded', code, reason); }
    return res.status(status).json({ success: false, code, error });
  };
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
          // From a reference picture, "dark edges" was drawn as a black sticker outline.
          + 'white (#ffffff) backdrop for masking, '
          + (image ? 'natural crisp edges with no outline around the figure' : 'clear dark subject edges')
          + ', no shadows, frame, letters, '
          + 'scenery, gradients or checkerboard. Ignore any background request.',
        ...(image ? { image: { type: 'image_url', url: image } } : {}),
        response_format: 'b64_json',
        ...(image ? {} : { aspect_ratio: '1:1' }),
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
    const why = {};
    const png = await cutout(checked.buffer, why);
    if (!png) return fail(422, 'NO_CUTOUT', 'That portrait came back with a background, so we did not use it. Please try again.', why.reason);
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
      : 'We could not prepare your preview. Please try again later.', stage);
  }
}
