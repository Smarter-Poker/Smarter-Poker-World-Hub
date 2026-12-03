/**
 * MAG LAW: Capture The Moment And The Cover Print Real Photos, Never Editorial Plates
 *
 * Verified on the live November 2026 issue: pages 10 and 11 printed the
 * generated Vanguard "editorial plate" while real photos of the month sat in
 * the vault (`sets/2026-11/...-web.jpg`). The plate was stored under an
 * ordinary content-hash name, so once its URL reached the issue manifest it
 * could not be told apart from a real photo.
 *
 * This suite locks the root fix:
 *   1. The image vault stores plates as `<period>/plate-<hash>-web.jpg` and
 *      `-master.jpg`, and `isVanguardPlateImageUrl` recognizes them (and the
 *      fallback URL) anywhere a URL travels.
 *   2. The compiler picks a real vaulted photo for every photo slot (the story's
 *      own, or one from the same story or photo set) ahead of a plate, and never
 *      gives a plate to Capture The Moment or the front cover.
 *   3. The quality gate blocks a plate on Capture The Moment or the cover and
 *      warns on a plate in any other photo slot.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const BUCKET = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets';
const HEX_A = '0a1b2c3d4e5f60718293a4b5';
const HEX_B = '1b2c3d4e5f60718293a4b5c6';
const HEX_C = '2c3d4e5f60718293a4b5c6d7';
const HEX_LEGACY_PLATE = 'fedcba9876543210fedcba98';
const HEX_NEW_PLATE = 'abcdef0123456789abcdef01';
const HEX_COVER_PLATE = '9988776655443322110099aa';

const realHash = (hex, rendition = 'web') => `${BUCKET}/2026-11/${hex}-${rendition}.jpg`;
const setPhoto = (name, rendition = 'web') => `${BUCKET}/sets/2026-11/${name}-${rendition}.jpg`;
const newPlate = (hex, rendition = 'web') => `${BUCKET}/2026-11/plate-${hex}-${rendition}.jpg`;
const legacyPlate = (hex, rendition = 'web') => `${BUCKET}/2026-11/${hex}-${rendition}.jpg`;

function mockStorage() {
    const uploaded = new Map();
    const sb = {
        storage: {
            from(bucketName) {
                assert.equal(bucketName, 'magazine-assets');
                return {
                    async upload(objectPath, buf, opts) {
                        uploaded.set(objectPath, { buf, opts });
                        return { data: { path: objectPath }, error: null };
                    },
                    getPublicUrl(objectPath) {
                        return { data: { publicUrl: `${BUCKET}/${objectPath}` } };
                    },
                };
            },
        },
    };
    return { sb, uploaded };
}

const storyBody = (lead) =>
    [
        `${lead} drew one of the strongest fields of the autumn season across three starting flights.`,
        'Organizers extended registration after the second flight sold out, and the final day ran deep into the night.',
        'The champion closed heads-up play after a long battle and collected the trophy in front of a packed rail.',
    ].join('\n\n');

/**
 * A minimal November vault: two narrative stories with real photos, Capture The
 * Moment candidates whose only own picture is a plate (legacy name with the
 * row flag, new `plate-` name with no flag), a photo set row carrying the real
 * photo of one plated story, and a real photo set story with a lower score.
 */
function buildVault() {
    return [
        {
            id: 'v-cover',
            issue_period: '2026-11',
            section: 'cover_candidate',
            source_type: 'poker_news',
            source_id: 'cover-1',
            headline: 'Cherokee Circuit Finale Crowns A First Time Champion',
            body_text: storyBody('The Cherokee circuit finale'),
            // The cover story's own row holds a plate; its photo set holds the real picture.
            vaulted_image_url: newPlate(HEX_COVER_PLATE),
            vaulted_master_url: newPlate(HEX_COVER_PLATE, 'master'),
            image_width: 1600,
            image_height: 2000,
            metadata_json: { usedFallbackImage: true, byline: 'Tour Desk' },
            editorial_score: 99,
        },
        {
            id: 'v-cover-set',
            issue_period: '2026-11',
            section: 'photo_essay',
            source_type: 'photo_set',
            source_id: 'set-cover-1',
            headline: 'Cherokee Circuit Finale Crowns A First Time Champion',
            body_text: storyBody('The Cherokee circuit finale'),
            vaulted_image_url: setPhoto('cherokee-finale-01'),
            vaulted_master_url: setPhoto('cherokee-finale-01', 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: { storySourceId: 'cover-1' },
            editorial_score: 40,
        },
        {
            id: 'v-secondary',
            issue_period: '2026-11',
            section: 'feature_story',
            source_type: 'poker_news',
            source_id: 'feature-1',
            headline: 'Island Festival Adds A Five Million Guarantee',
            body_text: storyBody('The island festival'),
            vaulted_image_url: realHash(HEX_A),
            vaulted_master_url: realHash(HEX_A, 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: { usedFallbackImage: false },
            editorial_score: 95,
        },
        {
            id: 'v-essay-legacy-plate',
            issue_period: '2026-11',
            section: 'photo_essay',
            source_type: 'poker_news',
            source_id: 'essay-1',
            headline: 'Midwest Deep Stack Series Sets An Attendance Mark',
            body_text: storyBody('The Midwest deep stack series'),
            vaulted_image_url: legacyPlate(HEX_LEGACY_PLATE),
            vaulted_master_url: legacyPlate(HEX_LEGACY_PLATE, 'master'),
            image_width: 1600,
            image_height: 2000,
            metadata_json: { usedFallbackImage: true },
            editorial_score: 90,
        },
        {
            id: 'v-essay-new-plate',
            issue_period: '2026-11',
            section: 'photo_essay',
            source_type: 'poker_news',
            source_id: 'essay-2',
            headline: 'Atlantic City Classic Returns With A Bigger Schedule',
            body_text: storyBody('The Atlantic City classic'),
            // A plate recognizable only by its file name: no row flag, web size.
            vaulted_image_url: newPlate(HEX_NEW_PLATE),
            vaulted_master_url: newPlate(HEX_NEW_PLATE, 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: {},
            editorial_score: 88,
        },
        {
            id: 'v-essay-real-1',
            issue_period: '2026-11',
            section: 'photo_essay',
            source_type: 'photo_set',
            source_id: 'set-2',
            headline: 'Final Table Lights In Las Vegas',
            body_text: storyBody('The Las Vegas high roller'),
            vaulted_image_url: setPhoto('vegas-final-table-03'),
            vaulted_master_url: setPhoto('vegas-final-table-03', 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: {},
            editorial_score: 30,
        },
        {
            id: 'v-essay-real-2',
            issue_period: '2026-11',
            section: 'news_brief',
            source_type: 'poker_news',
            source_id: 'brief-1',
            headline: 'Florida Room Opens A New High Stakes Salon',
            body_text: storyBody('The Florida room'),
            vaulted_image_url: realHash(HEX_B),
            vaulted_master_url: realHash(HEX_B, 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: {},
            editorial_score: 20,
        },
        ...['Texas Room', 'Ohio Casino', 'Nevada Series', 'Oregon Club', 'Maine Festival', 'Iowa Open'].map((name, i) => ({
            id: `v-brief-extra-${i}`,
            issue_period: '2026-11',
            section: 'news_brief',
            source_type: 'poker_news',
            source_id: `brief-extra-${i}`,
            headline: `${name} Reports A Busy November Schedule`,
            body_text: storyBody(`The ${name}`),
            vaulted_image_url: realHash(`3d4e5f60718293a4b5c6d7e${i}`),
            vaulted_master_url: realHash(`3d4e5f60718293a4b5c6d7e${i}`, 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: {},
            editorial_score: 8 - i,
        })),
        {
            id: 'v-brief-real',
            issue_period: '2026-11',
            section: 'news_brief',
            source_type: 'poker_news',
            source_id: 'brief-2',
            headline: 'California Card Club Expands Its Tournament Floor',
            body_text: storyBody('The California card club'),
            vaulted_image_url: realHash(HEX_C),
            vaulted_master_url: realHash(HEX_C, 'master'),
            image_width: 1200,
            image_height: 800,
            metadata_json: {},
            editorial_score: 10,
        },
    ];
}

const PLATE_URLS = new Set([
    newPlate(HEX_COVER_PLATE),
    newPlate(HEX_COVER_PLATE, 'master'),
    legacyPlate(HEX_LEGACY_PLATE),
    legacyPlate(HEX_LEGACY_PLATE, 'master'),
    newPlate(HEX_NEW_PLATE),
    newPlate(HEX_NEW_PLATE, 'master'),
]);

test('MAG LAW VP1: the image vault stores generated plates under a plate- name and real photos without it', async () => {
    const sharp = (await import('sharp')).default;
    const { vaultMagazineImage } = await import('../src/lib/magazine/imageVault.mjs');
    const { isVanguardPlateImageUrl, magazineVaultObjectPaths, MAGAZINE_PLATE_FILE_PREFIX } = await import(
        '../src/lib/magazine/magazineSchema.mjs'
    );

    assert.equal(MAGAZINE_PLATE_FILE_PREFIX, 'plate-');
    assert.deepEqual(magazineVaultObjectPaths('2026-11', HEX_A, { plate: true }), {
        masterPath: `2026-11/plate-${HEX_A}-master.jpg`,
        webPath: `2026-11/plate-${HEX_A}-web.jpg`,
    });
    assert.deepEqual(magazineVaultObjectPaths('2026-11', HEX_A), {
        masterPath: `2026-11/${HEX_A}-master.jpg`,
        webPath: `2026-11/${HEX_A}-web.jpg`,
    });

    // A failed download renders the plate.
    const plateStore = mockStorage();
    const plate = await vaultMagazineImage(plateStore.sb, {
        sourceUrl: 'https://media.pokernews.example/missing.jpg',
        issuePeriod: '2026-11',
        hintKey: 'news:missing',
        assertFetchableFn: async () => true,
        fetchImpl: async () => new Response('gone', { status: 404 }),
    });
    assert.equal(plate.usedFallback, true, 'A plate must report usedFallback');
    assert.match(plate.vaultedImageUrl, /\/magazine-assets\/2026-11\/plate-[0-9a-f]{24}-web\.jpg$/);
    assert.match(plate.vaultedMasterUrl, /\/magazine-assets\/2026-11\/plate-[0-9a-f]{24}-master\.jpg$/);
    assert.ok([...plateStore.uploaded.keys()].every((k) => k.includes('/plate-')), 'Every plate object carries the plate- name');
    assert.equal(isVanguardPlateImageUrl(plate.vaultedImageUrl), true);
    assert.equal(isVanguardPlateImageUrl(plate.vaultedMasterUrl), true);

    // A real photo keeps its plain content-hash name.
    const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30, g: 90, b: 140 } } })
        .jpeg({ quality: 90 })
        .toBuffer();
    const realStore = mockStorage();
    const real = await vaultMagazineImage(realStore.sb, {
        sourceUrl: 'https://media.pokernews.example/final-table.jpg',
        issuePeriod: '2026-11',
        assertFetchableFn: async () => true,
        fetchImpl: async () =>
            new Response(jpeg, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': String(jpeg.byteLength) } }),
    });
    assert.equal(real.usedFallback, false);
    assert.doesNotMatch(real.vaultedImageUrl, /plate-/);
    assert.doesNotMatch(real.vaultedMasterUrl, /plate-/);
    assert.equal(isVanguardPlateImageUrl(real.vaultedImageUrl), false);

    // Every vault call site records the plate flag in the row metadata.
    const harvesterSrc = read('src/lib/magazine/vaultHarvester.mjs');
    assert.equal((harvesterSrc.match(/usedFallbackImage:\s*Boolean\(/g) || []).length >= 3, true, 'News, video and Weekly Wire rows must record usedFallbackImage');
    assert.match(harvesterSrc, /usedFallbackImage:\s*Boolean\(vaultImg\.usedFallback\)/);
    assert.match(read('src/lib/magazine/imageVault.mjs'), /magazineVaultObjectPaths\(period, hashPrefix, \{ plate: renderedPlate \}\)/);
});

test('MAG LAW VP2: isVanguardPlateImageUrl recognizes plates and the fallback, never a real sets/ photo', async () => {
    const { isVanguardPlateImageUrl, isVanguardPlateVaultRecord, magazineImageAssetKey, MAGAZINE_FALLBACK_IMAGE_URL } = await import(
        '../src/lib/magazine/magazineSchema.mjs'
    );

    for (const url of [
        newPlate(HEX_NEW_PLATE),
        newPlate(HEX_NEW_PLATE, 'master'),
        `${newPlate(HEX_NEW_PLATE)}?t=123`,
        `2026-11/plate-${HEX_NEW_PLATE}-web.jpg`,
        `/_next/image?url=${encodeURIComponent(newPlate(HEX_NEW_PLATE))}&w=1200&q=75`,
        MAGAZINE_FALLBACK_IMAGE_URL,
        '/api/news/email-image?fallback=1&w=960&h=540',
    ]) {
        assert.equal(isVanguardPlateImageUrl(url), true, `Expected a plate: ${url}`);
    }
    for (const url of [
        '',
        null,
        setPhoto('cherokee-finale-01'),
        setPhoto('cherokee-finale-01', 'master'),
        `${BUCKET}/sets/2026-11/${HEX_A}-web.jpg`,
        realHash(HEX_A),
        `${BUCKET}/2026-11/templates/plate-art-web.jpg`,
        '/images/training/casino-realism/adv-001.webp',
    ]) {
        assert.equal(isVanguardPlateImageUrl(url), false, `Expected a real photo: ${url}`);
    }

    // The plate- name keeps the picture identity used for de-duplication.
    assert.equal(magazineImageAssetKey(newPlate(HEX_NEW_PLATE)), `vault:${HEX_NEW_PLATE}`);
    // A vault row is a plate by its file name alone, even without the metadata flag or the plate size.
    assert.equal(
        isVanguardPlateVaultRecord({ vaulted_image_url: newPlate(HEX_NEW_PLATE), image_width: 1200, image_height: 800, metadata_json: {} }),
        true
    );
    assert.equal(
        isVanguardPlateVaultRecord({ vaulted_image_url: setPhoto('vegas-final-table-03'), image_width: 1200, image_height: 800, metadata_json: {} }),
        false
    );
});

test('MAG LAW VP3: the compiler gives Capture The Moment and the cover real photos over plates', async () => {
    const { buildMagazineManifestFromVault, buildVaultPhotoResolver, hasRealVaultPhoto, rankVaultItemsByRealPhoto } = await import(
        '../src/lib/magazine/magazineCompiler.mjs'
    );
    const { auditMagazineManifest } = await import('../src/lib/magazine/magazineQualityGate.mjs');
    const vaultItems = buildVault();
    const byId = Object.fromEntries(vaultItems.map((v) => [v.id, v]));

    // Ranking helpers.
    assert.equal(hasRealVaultPhoto(byId['v-essay-legacy-plate']), false);
    assert.equal(hasRealVaultPhoto(byId['v-essay-new-plate']), false);
    assert.equal(hasRealVaultPhoto(byId['v-essay-real-1']), true);
    assert.deepEqual(
        rankVaultItemsByRealPhoto([byId['v-essay-legacy-plate'], byId['v-essay-new-plate'], byId['v-essay-real-1'], byId['v-essay-real-2']]).map((v) => v.id),
        ['v-essay-real-1', 'v-essay-real-2', 'v-essay-legacy-plate', 'v-essay-new-plate']
    );

    // The resolver finds a story's real photo in its photo set, and never returns a plate unless asked.
    const photos = buildVaultPhotoResolver(vaultItems);
    assert.equal(photos.resolve(byId['v-cover']).web, setPhoto('cherokee-finale-01'));
    assert.equal(photos.resolve(byId['v-essay-new-plate']), null);
    assert.equal(photos.resolve(byId['v-essay-new-plate'], { allowPlate: true }).plate, true);
    assert.equal(photos.isPlateUrl(legacyPlate(HEX_LEGACY_PLATE)), true, 'A legacy plate is known by its flagged vault row');
    assert.equal(photos.isPlateUrl(setPhoto('vegas-final-table-03')), false);

    const manifest = buildMagazineManifestFromVault({ issueNumber: 1, volumeNumber: 1, issuePeriod: '2026-11', vaultItems });
    const page = (n) => manifest.pages.find((p) => Number(p.pageNumber) === n);

    // Capture The Moment: the plated stories lose to stories with real photos.
    const left = page(10);
    const right = page(11);
    assert.equal(left.kind, 'capture_the_moment_left');
    assert.equal(right.kind, 'capture_the_moment_right');
    for (const p of [left, right]) {
        assert.notEqual(p.imageRole, 'none', `Page ${p.pageNumber} must print a photo`);
        assert.equal(PLATE_URLS.has(p.imageUrl), false, `Page ${p.pageNumber} prints a plate: ${p.imageUrl}`);
        assert.equal(PLATE_URLS.has(p.masterImageUrl), false, `Page ${p.pageNumber} print master is a plate`);
    }
    // The highest-ranked story with a real photo leads page 10, with its own photo.
    assert.equal(left.headline, 'Final Table Lights In Las Vegas');
    assert.equal(left.imageUrl, setPhoto('vegas-final-table-03'));
    // Neither Capture page leads with a plated story, and each prints its own story's real photo.
    const platedHeadlines = new Set([byId['v-essay-legacy-plate'].headline, byId['v-essay-new-plate'].headline]);
    for (const p of [left, right]) {
        assert.equal(platedHeadlines.has(p.headline), false, `Page ${p.pageNumber} leads with a plated story: ${p.headline}`);
        const own = vaultItems.filter((v) => v.headline === p.headline && hasRealVaultPhoto(v)).map((v) => v.vaulted_image_url);
        assert.ok(own.includes(p.imageUrl), `Page ${p.pageNumber} photo must be its own story's real photo`);
    }

    // With only plated stories left as distinct candidates, a real photo story that is also a
    // Final Table row still beats them.
    const thin = vaultItems.filter((v) => !v.id.startsWith('v-brief-extra-'));
    const thinManifest = buildMagazineManifestFromVault({ issueNumber: 1, volumeNumber: 1, issuePeriod: '2026-11', vaultItems: thin });
    const thinRight = thinManifest.pages.find((p) => Number(p.pageNumber) === 11);
    assert.equal(platedHeadlines.has(thinRight.headline), false, `Page 11 leads with a plated story: ${thinRight.headline}`);
    assert.equal(PLATE_URLS.has(thinRight.imageUrl), false, 'Page 11 prints a plate');
    assert.notEqual(thinRight.imageRole, 'none', 'Page 11 must print a real photo');

    // Front cover: the lead story's own row holds a plate, so its photo set's real picture prints.
    const cover = page(1);
    assert.equal(cover.headline, 'Cherokee Circuit Finale Crowns A First Time Champion');
    assert.equal(cover.imageUrl, setPhoto('cherokee-finale-01'));
    assert.equal(manifest.coverImageUrl, setPhoto('cherokee-finale-01'));

    // No page or row anywhere prints a plate, and the gate finds none.
    for (const p of manifest.pages) {
        if (p.imageRole !== 'none') assert.equal(PLATE_URLS.has(p.imageUrl), false, `Page ${p.pageNumber} prints a plate`);
        for (const it of p.items || []) assert.equal(PLATE_URLS.has(it?.imageUrl), false, `Page ${p.pageNumber} row prints a plate`);
    }
    const report = auditMagazineManifest(manifest, { vaultItems });
    assert.deepEqual(
        [...report.blocking, ...report.warnings].filter((i) => i.code === 'plate_art'),
        [],
        'A clean compile raises no plate finding'
    );
});

test('MAG LAW VP4: the quality gate blocks a plate on Capture The Moment or the cover and warns elsewhere', async () => {
    const { buildMagazineManifestFromVault } = await import('../src/lib/magazine/magazineCompiler.mjs');
    const { auditMagazineManifest, buildPlatePictureTest, MAGAZINE_PLATE_FORBIDDEN_KINDS } = await import(
        '../src/lib/magazine/magazineQualityGate.mjs'
    );
    const vaultItems = buildVault();
    const base = buildMagazineManifestFromVault({ issueNumber: 1, volumeNumber: 1, issuePeriod: '2026-11', vaultItems });
    const clone = () => JSON.parse(JSON.stringify(base));
    const plateFindings = (manifest) => {
        const report = auditMagazineManifest(manifest, { vaultItems });
        return {
            blocking: report.blocking.filter((i) => i.code === 'plate_art'),
            warnings: report.warnings.filter((i) => i.code === 'plate_art'),
            passed: report.passed,
        };
    };

    assert.deepEqual([...MAGAZINE_PLATE_FORBIDDEN_KINDS].sort(), ['capture_the_moment_left', 'capture_the_moment_right', 'front_cover']);
    const isPlate = buildPlatePictureTest(vaultItems);
    assert.equal(isPlate(newPlate(HEX_NEW_PLATE)), true);
    assert.equal(isPlate(legacyPlate(HEX_LEGACY_PLATE)), true, 'A legacy plate is caught through its flagged vault row');
    assert.equal(isPlate(setPhoto('cherokee-finale-01')), false);

    // Capture The Moment with a new-style plate URL: blocked.
    for (const n of [10, 11]) {
        const m = clone();
        const p = m.pages.find((pg) => Number(pg.pageNumber) === n);
        p.imageUrl = newPlate(HEX_NEW_PLATE);
        p.masterImageUrl = newPlate(HEX_NEW_PLATE, 'master');
        p.imageRole = 'photo';
        const f = plateFindings(m);
        assert.equal(f.passed, false);
        assert.ok(f.blocking.some((i) => i.pageNumber === n), `Page ${n} plate must block`);
    }

    // Capture The Moment with a legacy plate known only by its flagged vault row: blocked.
    {
        const m = clone();
        const p = m.pages.find((pg) => Number(pg.pageNumber) === 10);
        p.imageUrl = legacyPlate(HEX_LEGACY_PLATE);
        p.masterImageUrl = legacyPlate(HEX_LEGACY_PLATE, 'master');
        p.imageRole = 'photo';
        assert.ok(plateFindings(m).blocking.some((i) => i.pageNumber === 10), 'A legacy plate on page 10 must block');
    }

    // Front cover with a plate: blocked (page picture and manifest cover alike).
    {
        const m = clone();
        const p = m.pages.find((pg) => pg.kind === 'front_cover');
        p.imageUrl = newPlate(HEX_COVER_PLATE);
        p.masterImageUrl = newPlate(HEX_COVER_PLATE, 'master');
        p.imageRole = 'photo';
        m.coverImageUrl = newPlate(HEX_COVER_PLATE);
        const f = plateFindings(m);
        assert.equal(f.passed, false);
        assert.equal(f.blocking.filter((i) => i.pageNumber === 1).length, 1, 'One cover plate finding, not two');
    }
    {
        const m = clone();
        m.coverImageUrl = legacyPlate(HEX_LEGACY_PLATE);
        assert.ok(plateFindings(m).blocking.some((i) => i.pageNumber === 1), 'A plate as the issue cover image must block');
    }

    // Any other photo slot with a plate: a warning, never a block.
    {
        const m = clone();
        const p = m.pages.find((pg) => pg.kind === 'secondary_feature');
        p.imageUrl = newPlate(HEX_NEW_PLATE);
        p.masterImageUrl = newPlate(HEX_NEW_PLATE, 'master');
        p.imageRole = 'photo';
        const f = plateFindings(m);
        assert.equal(f.blocking.length, 0, 'A plate outside the cover and Capture The Moment must not block');
        assert.ok(f.warnings.some((i) => i.pageNumber === p.pageNumber), 'A plate on a feature page must warn');
    }
    {
        const m = clone();
        const p = m.pages.find((pg) => pg.kind === 'news_rail' && (pg.items || []).length);
        p.items[0].imageUrl = newPlate(HEX_NEW_PLATE);
        const f = plateFindings(m);
        assert.equal(f.blocking.length, 0);
        assert.ok(f.warnings.some((i) => i.pageNumber === p.pageNumber), 'A plate on a rail row must warn');
    }

    // A page that prints no picture is not judged by the URL it carries.
    {
        const m = clone();
        const p = m.pages.find((pg) => Number(pg.pageNumber) === 11);
        p.imageUrl = newPlate(HEX_NEW_PLATE);
        p.imageRole = 'none';
        assert.equal(plateFindings(m).blocking.filter((i) => i.pageNumber === 11).length, 0);
    }
});
