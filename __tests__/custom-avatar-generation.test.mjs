import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';
import * as uploadValidation from '../src/lib/security/uploadValidation.mjs';
import * as serverFeatureGate from '../src/lib/gates/serverFeatureGate.js';
import * as passes from '../src/content/product/passes.mjs';
import * as avatarPreview from '../src/lib/avatars/avatarPreview.mjs';

// Creation is off for players (custom-avatar-creation-is-off.law.test.mjs). The creator stays
// proven here with its switch on, so turning it back on is not a rebuild.
const creationOn = { ...passes, CUSTOM_AVATAR_CREATION_OPEN: true };
const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const origin = 'https://fixture.invalid';
const prefix = origin + '/storage/v1/object/public/custom-avatars/generated/' + user + '_';
const preview = prefix + 'aa2de60da1504a998810372b91bf19d4.png';
const fixture = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#ffffff' } })
  .composite([{ input: Buffer.from('<svg width="114" height="190"><ellipse cx="57" cy="95" rx="57" ry="95" fill="#402211"/></svg>') },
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
  const calls = [], uploads = [], limits = [], failures = [];
  const db = {
    from(table) {
      if (table === 'client_error_events') return { insert: async row => { failures.push(row); return { error: null }; } };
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
    passes: creationOn,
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
  return { res, calls, uploads, limits, failures };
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
    const { data: rgba, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [1024, 1024, 4], 'the square the table draws');
    const alpha = (x, y) => rgba[(y * 1024 + x) * 4 + 3];
    assert.equal(alpha(0, 0), 0);
    assert.equal(alpha(512, 528), 255, 'preserve enclosed white detail');
    assert.equal(alpha(512, 843), 0, 'no white patch where the character closes in the backdrop');
    assert.equal(calls[0].payload.aspect_ratio, route === 'generate-from-text' ? '1:1' : undefined);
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

test('every finished portrait is the square the table draws, crown near the top, whatever shape the model returned', async () => {
  const draw = (w, h, body) => sharp(Buffer.from('<svg width="' + w + '" height="' + h + '"><rect width="' + w + '" height="' + h + '" fill="#fff"/>' + body + '</svg>'))
    .png().toBuffer();
  const pictures = {
    landscape: await draw(600, 400, '<path d="M200 400V260L250 120H350L400 260V400Z" fill="#402211"/>'),
    portrait: await draw(300, 400, '<path d="M0 400V260L90 60H210L300 260V400Z" fill="#402211"/>'),
    wide: await draw(256, 256, '<path d="M4 256Q4 130 90 60Q92 30 128 30Q164 30 166 60Q252 130 252 256Z" fill="#402211"/>'),
    small: await draw(600, 400, '<path d="M240 300Q240 200 270 160Q300 120 330 160Q360 200 360 300Z" fill="#402211"/>'),
  };
  for (const [name, picture] of Object.entries(pictures)) {
    const png = await avatarPreview.cutout(picture);
    assert.ok(png, name + ' is accepted');
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [1024, 1024], name);
    let crown = -1, left = 1024, right = 0;
    for (let i = 0; i < 1024 * 1024; i++) {
      if (data[i * 4 + 3] < 128) continue;
      if (crown < 0) crown = Math.floor(i / 1024);
      left = Math.min(left, i % 1024);
      right = Math.max(right, i % 1024);
    }
    assert.ok(crown >= 55 && crown <= 70, name + ' crown at ' + crown);
    assert.ok(Math.abs(left + right - 1023) <= 6, name + ' is centred');
    assert.ok(right - left > 440, name + ' fills the frame');
  }
  assert.equal(await avatarPreview.cutout(await draw(256, 256, '<rect y="20" width="256" height="236" fill="#305060"/>')), null, 'scenery is refused');
});
test('small gaps go and highlights stay', async () => {
  const png = await avatarPreview.cutout(await sharp(Buffer.from('<svg width="1024" height="1024">'
    + '<defs><radialGradient id="g"><stop stop-color="#fff"/><stop offset=".35" stop-color="#fbfbfb"/><stop offset="1" stop-color="#402211"/></radialGradient></defs>'
    + '<rect width="1024" height="1024" fill="#fff"/><path d="M232 1024Q232 500 400 200Q512 -76 624 200Q792 500 792 1024Z" fill="#402211"/>'
    + '<rect x="420" y="300" width="24" height="24" fill="#fff"/><circle cx="600" cy="600" r="60" fill="url(#g)"/>'
    + '<rect x="400" y="800" width="200" height="3" fill="#fff"/>'
    // Backdrop between a crown and pale fur: one side is not a sharp edge.
    + '<rect x="300" y="640" width="60" height="60" fill="#fff"/><rect x="300" y="700" width="60" height="12" fill="#d8d2c8"/>'
    // The space above a pale ear: soft along half of its border, and grainy.
    + '<rect x="300" y="820" width="60" height="30" fill="#fff"/><rect x="300" y="820" width="60" height="4" fill="#f9f9f9"/><rect x="286" y="850" width="90" height="12" fill="#d8d2c8"/></svg>')).png().toBuffer());
  const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  let holes = 0;
  for (let y = 200; y < 860; y++) for (let x = 400; x < 640; x++) if (data[(y * 1024 + x) * 4 + 3] === 0) holes++;
  assert.ok(holes > 400 && holes < 900, 'exactly the 24 pixel gap opens, not the highlight or the line: ' + holes);
  assert.equal(data[(791 * 1024 + 294) * 4 + 3], 0, 'a gap beside pale fur opens too');
  assert.equal(data[(988 * 1024 + 294) * 4 + 3], 0, 'a gap that is soft along half its border opens too');
});
test('the edge of a cutout carries no white outline', async () => {
  const png = await avatarPreview.cutout(await sharp(Buffer.from('<svg width="1024" height="1024">'
    + '<rect width="1024" height="1024" fill="#fff"/><circle cx="512" cy="600" r="380" fill="#181010"/></svg>')).png().toBuffer());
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

test('a portrait drawn on a card is refused, with or without scenery inside', async () => {
  const card = fill => sharp(Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/>'
    + '<rect x="190" y="60" width="640" height="880" rx="30" fill="' + fill + '"/>'
    + '<circle cx="512" cy="330" r="170" fill="#a55c32"/><rect x="300" y="540" width="424" height="400" rx="60" fill="#8a1f1f"/></svg>')).png().toBuffer();
  assert.equal(await avatarPreview.cutout(await card('#000000')), null);
  assert.equal(await avatarPreview.cutout(await card('#c79a3a')), null);
  const figure = extra => sharp(Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/>' + extra
    + '<path d="M390 270Q372 170 380 100Q512 60 644 100Q652 170 634 270Z" fill="#222"/><ellipse cx="512" cy="285" rx="250" ry="34" fill="#222"/>'
    + '<circle cx="512" cy="430" r="150" fill="#a55c32"/><path d="M160 1024Q180 560 512 560Q844 560 864 1024Z" fill="#8a1f1f"/></svg>')).png().toBuffer();
  const hat = await figure('');
  // What the live check returned: the figure is right and blocks of the room stay behind it.
  const room = Array.from({ length: 16 }, (_, i) => '<rect x="' + (120 + (i % 4) * 190) + '" y="' + (120 + (i >> 2) * 170 + (i % 3) * 40)
    + '" width="230" height="150" fill="rgb(' + (60 + i * 9) + ',90,80)"/>').join('');
  assert.equal(await avatarPreview.cutout(await figure(room)), null, 'pieces of the room are a background');
  assert.ok(await avatarPreview.cutout(hat), 'a top hat is not a card');
});

test('the photo request asks for a new studio picture, not a card or a cut-out', async () => {
  const { calls } = await run('generate-from-photo');
  assert.doesNotMatch(calls[0].payload.prompt, /poker portrait|cut out|paper|erase/i);
  assert.match(calls[0].payload.prompt, /pure white studio wall/);
  assert.match(calls[0].payload.prompt, /never a photograph/);
  assert.match(calls[0].payload.prompt, /no outline around the figure/);
  assert.doesNotMatch(calls[0].payload.prompt, /dark subject edges/);
  // The caption both creators send for a photo alone is never sent as a style.
  const caption = 'A portrait from my photo';
  const { calls: plain } = await run('generate-from-photo', { body: { photoBase64: dataUri, prompt: caption } });
  assert.ok(!plain[0].payload.prompt.includes(caption));
  const { calls: wished } = await run('generate-from-photo', { body: { photoBase64: dataUri, prompt: 'as a pirate' } });
  assert.match(wished[0].payload.prompt, /"as a pirate"/);
  assert.ok(readFileSync('src/components/avatars/CustomAvatarBuilder.jsx', 'utf8').includes("'" + caption + "'"));
});

test('a full figure is kept to head and shoulders, and a tall close-up is left whole', async () => {
  const draw = body => sharp(Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/>' + body + '</svg>')).png().toBuffer();
  const faceWidth = async picture => {
    const { data } = await sharp(await avatarPreview.cutout(await draw(picture))).raw().toBuffer({ resolveWithObject: true });
    let widest = 0;
    for (let y = 0; y < 1024; y++) {
      let n = 0;
      for (let x = 0; x < 1024; x++) if (data[(y * 1024 + x) * 4 + 3] > 200 && data[(y * 1024 + x) * 4] > 150) n++;
      widest = Math.max(widest, n);
    }
    return widest;
  };
  const face = await faceWidth('<path d="M480 300H544V400H480Z" fill="#a55c32"/><circle cx="512" cy="200" r="120" fill="#a55c32"/>'
    + '<path d="M512 370Q760 370 800 640Q820 860 740 920Q640 990 512 980Q384 990 284 920Q204 860 224 640Q264 370 512 370Z" fill="#302018"/>');
  assert.ok(face > 380, 'the face fills more of the frame than the 268 pixels a full figure gives it: ' + face);
  assert.equal(avatarPreview.keptHeight((x, y) => Math.hypot((x - 100) / 100, (y - 170) / 170) < 1, 200, 340), 340, 'an egg-shaped close-up has no neck');
  assert.equal(avatarPreview.keptHeight(() => true, 300, 330), 330);
});

test('every failed try is recorded with its reason and never the description or the photo', async () => {
  const solid = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#003344' } }).png().toBuffer();
  for (const [route, opts, code, reason, source] of [
    ['generate-from-text', { image: solid }, 'AVATAR_NO_CUTOUT', 'background', 'avatar.preview.text'],
    ['generate-from-photo', { image: solid }, 'AVATAR_NO_CUTOUT', 'background', 'avatar.preview.photo'],
    ['generate-from-text', { providerStatus: 422 }, 'AVATAR_IMAGE_REFUSED', 'IMAGE_REFUSED', 'avatar.preview.text'],
    ['generate-from-text', { uploadError: { message: 'x' } }, 'AVATAR_PREVIEW_FAILED', 'storage', 'avatar.preview.text'],
  ]) {
    const { failures } = await run(route, opts);
    assert.equal(failures.length, 1, code);
    assert.deepEqual([failures[0].user_id, failures[0].code, failures[0].message, failures[0].source], [user, code, reason, source]);
    assert.doesNotMatch(JSON.stringify(failures[0]), /A fox|base64/);
  }
  assert.equal((await run('generate-from-text')).failures.length, 0, 'a finished portrait is not a failure');
});

test('a line the model leaves along the edge never moves the character', async () => {
  const figure = '<circle cx="512" cy="560" r="150" fill="#a55c32"/><path d="M260 1024Q280 720 512 720Q744 720 764 1024Z" fill="#20407a"/>';
  const crown = async line => {
    const png = await avatarPreview.cutout(await sharp(Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/>'
      + figure + line + '</svg>')).png().toBuffer());
    const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    return Math.floor(data.findIndex((v, i) => i % 4 === 3 && v > 128) / 4 / 1024);
  };
  const clean = await crown('');
  for (const line of ['<rect x="1023" y="40" width="1" height="400" fill="#a0a0a0"/>', '<rect x="0" y="100" width="3" height="600" fill="#555"/>',
    '<rect x="1" y="1" width="1022" height="1022" fill="none" stroke="#888" stroke-width="2"/>']) {
    assert.equal(await crown(line), clean, line);
  }
  assert.ok(clean >= 55 && clean <= 70);
});
