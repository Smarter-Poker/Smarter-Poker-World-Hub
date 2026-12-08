import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const card = readFileSync(new URL('../src/components/news/VideoCard.js', import.meta.url), 'utf8');

function loadShouldContain() {
    const start = card.indexOf('export function shouldContainVideoThumbnail');
    assert.notEqual(start, -1, 'missing shouldContainVideoThumbnail export');
    const end = card.indexOf('function VideoCardBody', start);
    assert.notEqual(end, -1);
    const fnSrc = card.slice(start, end).replace('export function', 'function');
    return new Function(`${fnSrc}\nreturn shouldContainVideoThumbnail;`)();
}

const shouldContain = loadShouldContain();

test('native playback always letterboxes, even without a measured size', () => {
    assert.equal(shouldContain({ playback_type: 'native' }), true);
    assert.equal(shouldContain({ playback_type: 'native' }, { width: 1920, height: 1080 }), true);
});

test('portrait thumbnails letterbox even when they are YouTube embeds', () => {
    assert.equal(shouldContain({ playback_type: 'youtube_embed' }, { width: 1080, height: 1920 }), true);
    assert.equal(shouldContain({}, { width: 9, height: 16 }), true);
});

test('landscape YouTube thumbnails keep object-fit cover', () => {
    assert.equal(shouldContain({ playback_type: 'youtube_embed' }, { width: 1280, height: 720 }), false);
    assert.equal(shouldContain({ playback_type: 'youtube_embed' }), false);
    assert.equal(shouldContain({}, { width: 16, height: 9 }), false);
    assert.equal(shouldContain(null), false);
    assert.equal(shouldContain({}), false);
});

test('the 16:9 thumbnail box is unchanged and contain mode adds a blurred fill', () => {
    const start = card.indexOf('.video-thumbnail {');
    assert.notEqual(start, -1);
    const rule = card.slice(start, card.indexOf('}', start));
    assert.match(rule, /height: 180px;/);
    assert.match(rule, /width: 100%;/);
    assert.match(rule, /border-radius: 0;/);
    assert.match(card, /video-thumbnail--contain/);
    assert.match(card, /video-thumbnail__blur/);
    assert.match(card, /object-fit: contain/);
    assert.match(card, /filter: blur\(/);
    assert.match(card, /playback_type === 'native'/);
    // Landscape default stays cover so YouTube cards do not letterbox.
    assert.match(card, /object-fit: cover/);
});

test('memoisation watches playback_type so a native reel is not stuck in cover', () => {
    assert.match(card, /'playback_type'/);
});

test('the Videos tab cards show no view counts', () => {
    assert.doesNotMatch(card, /formatViews/);
    assert.doesNotMatch(card, /\bViews\b/);
    assert.doesNotMatch(card, /video\.views/);
});
