import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';
import * as uploadValidation from '../src/lib/security/uploadValidation.mjs';
import * as serverFeatureGate from '../src/lib/gates/serverFeatureGate.js';
import * as avatarPreview from '../src/lib/avatars/avatarPreview.mjs';

const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const origin = 'https://fixture.invalid';
const prefix = origin + '/storage/v1/object/public/custom-avatars/generated/' + user + '_';
const preview = prefix + 'aa2de60da1504a998810372b91bf19d4.png';
const fixture = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#ffffff' } })
  .composite([{ input: { create: { width: 114, height: 190, channels: 3, background: '#402211' } } },
    // A white shirt is shaded; backdrop closed in by an arm or a horn is flat.
    { input: Buffer.from('<svg width="50" height="50"><defs><linearGradient id="g" x2="1" y2="1">'
      + '<stop stop-color="#fff"/><stop offset="1" stop-color="#dcdcdc"/></linearGradient></defs>'
      + '<rect width="50" height="50" fill="url(#g)"/></svg>') },
    { input: { create: { width: 24, height: 24, channels: 3, background: '#ffffff' } }, left: 116, top: 180 }])
  .png().toBuffer();
const dataUri = 'data:image/png;base64,' + fixture.toString('base64');
const requests = {
  'generate-from-text': { prompt: 'A fox' },
  'generate-from-photo': { photoBase64: dataUri },
  'edit-avatar': { imageUrl: preview, editPrompt: 'Smile' },
};

async function run(route, { access = { hasAccess: true, isVip: true }, count = 0, body = requests[route],
  uploadError = null, providerStatus = 200, image = fixture, authStatus, noKey } = {}) {
  const calls = [], uploads = [], limits = [];
  const db = {
    from(table) {
      assert.equal(table, 'custom_avatar_gallery');
      return {
        select() { return this; },
        eq(column, value) {
          if (column === 'user_id') assert.equal(value, user);
          if (column === 'is_deleted') assert.equal(value, false);
          return this;
        },
        then(resolve) { resolve({ count, data: [], error: null }); },
      };
    },
    storage: { from(bucket) {
      assert.equal(bucket, 'custom-avatars');
      return {
        upload: async (path, bytes, options) => {
          uploads.push({ path, bytes, options });
          return { data: { path }, error: uploadError };
        },
        getPublicUrl: path => ({ data: { publicUrl: origin + '/storage/v1/object/public/' + bucket + '/' + path } }),
      };
    } },
  };
  const imports = {
    serverAuth: { getServerUserWithFallback: async () => authStatus
      ? { user: null, error: 'refused', status: authStatus } : { user: { id: user } } },
    supabaseServerClient: { createClient: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { ai: {} },
      applyDurableRateLimit: async (_db, _res, { key }) => { limits.push(key); return true; } },
    apiErrorHandler: { reportApiError() {} }, sharp: { default: sharp },
    uploadValidation, avatarPreview, fetchableUrl: { assertFetchableUrl: async () => true },
    grokClient: { getGrokClient: () => ({ images: { generate: async () => { calls.push('obsolete'); return {}; } } }) },
    serverFeatureGate: { ...serverFeatureGate, checkServerFeatureAccess: async (_db, id, key) => {
      assert.equal(id, user);
      assert.equal(key, 'custom_avatar');
      return access;
    } },
  };
  const handler = await loadRoute('pages/api/avatar/' + route + '.js', { imports, globals: {
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: origin, SUPABASE_SERVICE_ROLE_KEY: 'fixture', XAI_API_KEY: noKey ? '' : 'fixture' } },
    fetch: async (url, init) => {
      calls.push({ url, payload: JSON.parse(init.body) });
      return Response.json({ data: [{ b64_json: image.toString('base64') }] }, { status: providerStatus });
    },
  } });
  const res = fakeRes();
  await handler.default({ method: 'POST', headers: { authorization: 'Bearer fixture' }, body: { ...body, userId: 'forged' } }, res);
  return { res, calls, uploads, limits };
}

for (const route of Object.keys(requests)) {
  test(route + ' makes one transparent preview from the signed-in player and never mutates a saved slot', async () => {
    const { res, calls, uploads, limits } = await run(route);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].payload.response_format, 'b64_json');
    if (route === 'generate-from-text') assert.match(calls[0].url, /\/generations$/);
    else {
      assert.match(calls[0].url, /\/edits$/);
      if (route === 'edit-avatar') assert.equal(calls[0].payload.image.url, preview);
      else assert.match(calls[0].payload.image.url, /^data:image\/png;base64,/);
    }
    assert.deepEqual(limits, ['avatar-image-model:min:' + user, 'avatar-image-model:day:' + user]);
    assert.equal(uploads.length, 1);
    const [{ path, bytes, options }] = uploads;
    assert.match(path, new RegExp('^generated/' + user + '_[a-f0-9]{32}\\.png$'));
    assert.equal(options.upsert, false);
    assert.equal(options.contentType, 'image/png');
    assert.equal(res.body.imageUrl, origin + '/storage/v1/object/public/custom-avatars/' + path);
    const rgba = await sharp(bytes).raw().toBuffer();
    assert.equal(rgba[3], 0);
    assert.equal(rgba[(128 * 256 + 128) * 4 + 3], 255, 'preserve enclosed white detail');
    assert.equal(rgba[(192 * 256 + 128) * 4 + 3], 0, 'no white patch where the character closes in the backdrop');
  });
  test(route + ' refuses unavailable access, denial, session failure and full galleries before billing', async () => {
    for (const [opts, status] of [
      [{ access: { hasAccess: false, reason: 'entitlement-unavailable' } }, 503],
      [{ access: { hasAccess: false, reason: 'not-entitled' } }, 403],
      [{ authStatus: 503 }, 503], [{ authStatus: 401 }, 401],
      [{ count: 5 }, 409], [{ access: { hasAccess: true, isVip: false }, count: 1 }, 409],
      [{ count: null }, 503], [{ noKey: true }, 503],
    ]) {
      const { res, calls, uploads } = await run(route, opts);
      assert.equal(res.statusCode, status, JSON.stringify(res.body));
      assert.equal(calls.length, 0);
      assert.equal(uploads.length, 0);
    }
  });
}
test('edit rejects another player’s preview and arbitrary remote input', async () => {
  for (const imageUrl of [preview.replace(user, 'foreign'), 'https://other.invalid/a.png', preview + '?fake=true']) {
    const { res, calls } = await run('edit-avatar', { body: { imageUrl, editPrompt: 'Smile' } });
    assert.equal(res.statusCode, 400);
    assert.equal(calls.length, 0);
  }
});
test('opaque, empty, invalid and refused responses cannot become gallery art', async () => {
  for (const background of ['#003344', '#ffffff', '#00000000']) {
    const image = await sharp({ create: { width: 256, height: 256, channels: 4, background } }).png().toBuffer();
    const { res, uploads } = await run('generate-from-text', { image });
    assert.equal(res.statusCode, 422);
    assert.equal(uploads.length, 0);
  }
  for (const opts of [{ image: Buffer.from('not an image') }, { providerStatus: 500 }, { uploadError: { message: 'sensitive detail' } }]) {
    const { res } = await run('generate-from-text', opts);
    assert.equal(res.body.success, false);
    assert.ok(res.statusCode >= 500);
    assert.doesNotMatch(JSON.stringify(res.body), /sensitive detail/);
  }
});

test('a wide character with a clean backdrop gets room, and scenery beside a character is still refused', async () => {
  const draw = body => sharp(Buffer.from('<svg width="256" height="256"><rect width="256" height="256" fill="#fff"/>' + body + '</svg>'))
    .png().toBuffer();
  const wide = await avatarPreview.cutout(await draw('<path d="M12 256V120L60 36H196L244 120V256Z" fill="#402211"/>'));
  assert.ok(wide, 'a wide character is not refused');
  const { width, height } = await sharp(wide).metadata();
  assert.ok(width > 256 && height === 256);
  const rgba = await sharp(wide).raw().toBuffer();
  assert.equal(rgba[3], 0);
  assert.equal(rgba[(200 * width + (width >> 1)) * 4 + 3], 255);
  assert.equal(await avatarPreview.cutout(await draw('<rect y="20" width="256" height="236" fill="#305060"/>')), null);
});
test('the edge of a cutout carries no white outline', async () => {
  const png = await avatarPreview.cutout(await sharp(Buffer.from('<svg width="256" height="256">'
    + '<rect width="256" height="256" fill="#fff"/><circle cx="128" cy="150" r="70" fill="#181010"/></svg>')).png().toBuffer());
  const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 128) assert.ok(data[i] < 140, 'a visible pixel at ' + (i / 4) + ' is still pale');
  }
});

import { customPortraitStyle, legacyPortraitMasks } from '../src/lib/avatars/customPortraitStyle.mjs';
test('legacy silhouettes retain transparent shoulders, and new previews have no extra mask', async () => {
  assert.deepEqual(customPortraitStyle(preview), {});
  assert.deepEqual(customPortraitStyle('/avatars/free/ninja.webp'), {});
  assert.equal(Object.keys(legacyPortraitMasks).length, 23);
  for (const mask of Object.values(legacyPortraitMasks)) {
    const encoded = mask.match(/^url\("data:image\/svg\+xml,(.*)"\)$/);
    assert.ok(encoded);
    const rgba = await sharp(Buffer.from(decodeURIComponent(encoded[1])))
      .resize(64, 64, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
    const open = (x, y) => rgba[4 * (64 * y + x) + 3] <= 16;
    let left = 0, right = 0, solid = 0, clear = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        if (rgba[4 * (64 * y + x) + 3] >= 192) solid++;
        if (!open(x, y)) continue;
        clear++;
        if (y < 32 && x < 16) left++;
        if (y < 32 && x >= 48) right++;
      }
    }
    assert.ok(solid >= 205 && clear >= 656 && Math.min(left, right) >= 144);
  }
});
test('legacy edits and unreadable photos never become model inputs', async () => {
  for (const [route, body] of [
    ['edit-avatar', { imageUrl: dataUri, editPrompt: 'smile' }],
    ['generate-from-photo', { photoBase64: 'data:image/png;base64,iVBORw0KGgo=' }],
    ['generate-from-text', { prompt: '  ' }],
  ]) {
    const { res, calls } = await run(route, { body });
    assert.ok([400, 415].includes(res.statusCode));
    assert.equal(calls.length, 0);
  }
});
